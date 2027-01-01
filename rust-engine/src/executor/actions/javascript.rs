//! JavaScript for macros. The interpreter only has the language itself and the
//! functions below: no files, no network, no programs, no access to the app.

use std::collections::HashMap;
use std::time::Duration;

#[cfg(windows)]
const MEMORY_LIMIT: usize = 64 * 1024 * 1024;

/// Run a script and return its result as text. Variables set by the script are
/// kept, also when it fails later on.
#[cfg(windows)]
pub fn execute_javascript(
    script: &str,
    vars: &mut HashMap<String, String>,
    timeout: Duration,
) -> Result<String, String> {
    use rquickjs::{CatchResultExt, Context, Function, Runtime, Value};
    use std::cell::RefCell;
    use std::rc::Rc;
    use std::time::Instant;

    let deadline = Instant::now() + timeout;
    let runtime = Runtime::new().map_err(|e| format!("JavaScript is not available: {}", e))?;
    runtime.set_memory_limit(MEMORY_LIMIT);
    runtime.set_interrupt_handler(Some(Box::new(move || {
        crate::cancel::is_cancelled() || Instant::now() >= deadline
    })));
    let context = Context::full(&runtime).map_err(|e| format!("JavaScript is not available: {}", e))?;

    let shared = Rc::new(RefCell::new(std::mem::take(vars)));
    let result = context.with(|ctx| {
        let run = || -> rquickjs::Result<String> {
            install_api(&ctx, &shared)?;
            // On lines of its own, the script may end with a comment
            let source = format!("(function() {{\n{}\n}})()", script);
            let mut value: Value = ctx.eval(source)?;
            if let Some(promise) = value.as_promise().cloned() {
                value = promise.finish()?;
            }
            let to_text: Function = ctx.eval(
                "(v) => v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)",
            )?;
            to_text.call((value,))
        };
        run().catch(&ctx).map_err(|e| e.to_string())
    });
    *vars = shared.take();

    result.map_err(|e| {
        if Instant::now() >= deadline {
            format!("JavaScript timed out after {} ms", timeout.as_millis())
        } else {
            format!("JavaScript error: {}", e.trim())
        }
    })
}

/// `kf` and `console`
#[cfg(windows)]
fn install_api<'js>(
    ctx: &rquickjs::Ctx<'js>,
    vars: &std::rc::Rc<std::cell::RefCell<HashMap<String, String>>>,
) -> rquickjs::Result<()> {
    use super::clipboard;
    use rquickjs::{prelude::{Coerced, Rest}, Ctx, Exception, Function, Object};
    use std::rc::Rc;

    let kf = Object::new(ctx.clone())?;
    let all = Rc::clone(vars);
    kf.set("getVariable", Function::new(ctx.clone(), move |name: Coerced<String>| {
        all.borrow().get(&name.0).cloned().unwrap_or_default()
    })?)?;
    let all = Rc::clone(vars);
    kf.set("setVariable", Function::new(ctx.clone(), move |name: Coerced<String>, value: Coerced<String>| {
        all.borrow_mut().insert(name.0, value.0);
    })?)?;
    kf.set("getClipboard", Function::new(ctx.clone(), |ctx: Ctx<'js>| {
        clipboard::get_clipboard_text().map_err(|e| Exception::throw_message(&ctx, &e))
    })?)?;
    kf.set("setClipboard", Function::new(ctx.clone(), |ctx: Ctx<'js>, text: Coerced<String>| {
        clipboard::set_clipboard_text(&text.0).map_err(|e| Exception::throw_message(&ctx, &e))
    })?)?;
    let log = Function::new(ctx.clone(), |parts: Rest<Coerced<String>>| {
        let text: Vec<&str> = parts.0.iter().map(|p| p.0.as_str()).collect();
        // The script asks for its text to be logged
        eprintln!("[JavaScript] {}", crate::logging::mask_tokens(&text.join(" ")));
    })?;
    kf.set("log", log.clone())?;
    ctx.globals().set("kf", kf)?;

    let console = Object::new(ctx.clone())?;
    for name in ["log", "warn", "error"] {
        console.set(name, log.clone())?;
    }
    ctx.globals().set("console", console)
}

#[cfg(not(windows))]
pub fn execute_javascript(_: &str, _: &mut HashMap<String, String>, _: Duration) -> Result<String, String> {
    Err("JavaScript is not supported on this platform".to_string())
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use crate::cancel::{self, CancelToken};
    use std::time::Instant;

    fn run(script: &str) -> Result<String, String> {
        execute_javascript(script, &mut HashMap::new(), Duration::from_secs(10))
    }

    #[test]
    fn results_become_text() {
        assert_eq!(run("return 'Änne € 😀'").unwrap(), "Änne € 😀");
        assert_eq!(run("return 6 * 7 // answer").unwrap(), "42");
        assert_eq!(run("const a = 1").unwrap(), "");
        assert_eq!(run("return null").unwrap(), "");
        assert_eq!(run("return { a: [1, 'x'] }").unwrap(), r#"{"a":[1,"x"]}"#);
        assert_eq!(run("return Promise.resolve(5).then(v => v + 1)").unwrap(), "6");
    }

    #[test]
    fn variables_can_be_read_and_changed() {
        let mut vars = HashMap::from([("n".to_string(), "4".to_string())]);
        let script = "kf.setVariable('double', Number(kf.getVariable('n')) * 2); kf.log('ok', 1); return kf.getVariable('missing')";
        assert_eq!(execute_javascript(script, &mut vars, Duration::from_secs(10)).unwrap(), "");
        assert_eq!(vars["double"], "8");
        assert_eq!(vars["n"], "4");

        let failing = "kf.setVariable('n', 'kept'); throw new Error('stop')";
        let error = execute_javascript(failing, &mut vars, Duration::from_secs(10)).unwrap_err();
        assert!(error.contains("stop"), "{error}");
        assert_eq!(vars["n"], "kept");
    }

    #[test]
    fn errors_name_the_reason() {
        assert!(run("return missing.value").unwrap_err().contains("missing"));
        assert!(run("return (").is_err());
    }

    #[test]
    fn nothing_outside_the_language_is_reachable() {
        for name in ["process", "require", "module", "Deno", "fetch", "XMLHttpRequest", "WebSocket", "std", "os", "window"] {
            assert_eq!(run(&format!("return typeof {name}")).unwrap(), "undefined", "{name}");
        }
        // The way out of Node's `vm` that worked before
        assert!(run("return kf.log.constructor('return process')()").is_err());
        assert!(run("return import('fs')").is_err());
    }

    #[test]
    fn endless_scripts_end_at_the_timeout_or_on_cancel() {
        let start = Instant::now();
        let error = execute_javascript("while (true) {}", &mut HashMap::new(), Duration::from_millis(200)).unwrap_err();
        assert!(error.contains("timed out"), "{error}");

        let token = CancelToken::new();
        let _scope = cancel::enter(token.clone());
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            token.cancel();
        });
        let endless = "while (true) { try { while (true) {} } catch {} }";
        assert!(execute_javascript(endless, &mut HashMap::new(), Duration::from_secs(60)).is_err());
        assert!(start.elapsed() < Duration::from_secs(10));
    }

    #[test]
    fn memory_is_limited() {
        assert!(run("const a = []; while (true) a.push('x'.repeat(1e6) + a.length)").is_err());
        assert!(run("const f = () => f() + 1; return f()").is_err());
    }
}
