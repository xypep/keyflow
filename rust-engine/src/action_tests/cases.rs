//! One check per action, in groups that can run on their own.

use super::lab::*;
use crate::executor::actions::clipboard::{get_clipboard_text, set_clipboard_text};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::time::Duration;
use winapi::um::winuser::*;

type Group = fn(&mut Lab);
pub const GROUPS: [(&str, Group); 12] = [
    ("variables", variables), ("flow", flow), ("files", files), ("clipboard", clipboard), ("input", input), ("windows", windows),
    ("prompts", prompts), ("execute", execute), ("image", image), ("notify", notify), ("web", web), ("system", system),
];

fn clip() -> String { get_clipboard_text().unwrap_or("(no text)".into()) }

fn has_format(format: u32) -> bool { unsafe { IsClipboardFormatAvailable(format) != 0 } }

/// Run one action on variables and compare them afterwards
fn vars(lab: &mut Lab, kind: &str, params: Value, before: Value, after: &[(&str, &str)]) -> Check {
    let names: Vec<&str> = after.iter().map(|(n, _)| *n).collect();
    let run = lab.run(json!([act(kind, params.clone())]), before, &names);
    run.result.clone().map_err(|e| format!("{params}: {e}"))?;
    for ((name, want), got) in after.iter().zip(&run.vars) {
        ensure(got == want, format!("{params}: {name} is {got:?}, want {want:?}"))?;
    }
    Ok(())
}

fn variables(lab: &mut Lab) {
    lab.works("set_variable", |l| vars(l, "set_variable", json!({ "variable": "a", "value": "Ä %b%" }), json!({ "b": "€" }), &[("a", "Ä €")]));
    lab.works("set_variable_calc", |l| vars(l, "set_variable_calc", json!({ "variable": "a", "expression": "(2 + 3) * %n%" }), json!({ "n": "4" }), &[("a", "20")]));
    lab.works("search_replace", |l| {
        vars(l, "search_replace", json!({ "variable": "a", "search": "x", "replace": "y", "regex": false }), json!({ "a": "axbx" }), &[("a", "ayby")])?;
        vars(l, "search_replace", json!({ "variable": "a", "search": "(\\d+)-(\\d+)", "replace": "$2/$1", "regex": true }), json!({ "a": "12-34" }), &[("a", "34/12")])
    });
    lab.works("filter_variable", |l| {
        for (filter, before, after) in [
            ("uppercase", "aß", "ASS"), ("lowercase", "ÄB", "äb"), ("trim", "  a ", "a"), ("sort_lines", "b\na", "a\nb"),
            ("reverse_lines", "1\n2", "2\n1"), ("remove_duplicate_lines", "a\nb\na", "a\nb"), ("length", "äbc", "3"), ("word_count", "a b  c", "3"),
            ("line_count", "a\nb", "2"), ("reverse", "abc", "cba"), ("url_encode", "a ü", "a%20%C3%BC"), ("url_decode", "a%20%C3%BC", "a ü"),
        ] {
            vars(l, "filter_variable", json!({ "variable": "a", "filter": filter }), json!({ "a": before }), &[("a", after)])?;
        }
        Ok(())
    });
    lab.works("set_dictionary_value", |l| {
        let set = |k: &str, v: &str| act("set_dictionary_value", json!({ "variable": "d", "key": k, "value": v }));
        // Read it back in the way a macro can
        let run = l.run(json!([set("k", "1"), set("k2", "2")]), json!({}), &["d", "d.k", "d[k]"]);
        run.result?;
        ensure(run.vars.iter().any(|v| v == "1" || v.contains("\"k\":\"1\"")), format!("no way to read it: {:?}", run.vars))
    });
    lab.works("append_variable", |l| vars(l, "append_variable", json!({ "variable": "a", "text": "2" }), json!({ "a": "1" }), &[("a", "12")]));
    lab.works("prepend_variable", |l| vars(l, "prepend_variable", json!({ "variable": "a", "text": "2" }), json!({ "a": "1" }), &[("a", "21")]));
    lab.works("substring_variable", |l| {
        vars(l, "substring_variable", json!({ "variable": "a", "start": 1, "length": 2 }), json!({ "a": "äbcd" }), &[("a", "bc")])?;
        vars(l, "substring_variable", json!({ "variable": "a", "start": 2, "length": -1 }), json!({ "a": "äbcd" }), &[("a", "cd")])
    });
    lab.works("set_json_value", |l| vars(l, "set_json_value", json!({ "variable": "j", "path": "user.name", "value": "Ä" }), json!({ "j": "{\"user\":{\"name\":\"x\"}}" }), &[("j", "{\"user\":{\"name\":\"Ä\"}}")]));
    lab.works("set_variables_from_json", |l| vars(l, "set_variables_from_json", json!({ "sourceVariable": "j" }), json!({ "j": "{\"a\":\"x\",\"n\":5}" }), &[("a", "x"), ("n", "5")]));
    lab.works("split_path", |l| vars(l, "split_path", json!({ "path": r"C:\a b\c.tar.gz", "variablePrefix": "p" }), json!({}),
        &[("p_dir", r"C:\a b"), ("p_filename", "c.tar.gz"), ("p_extension", "gz"), ("p_stem", "c.tar")]));
    lab.works("random_variable", |l| {
        let mut get = |p: Value| -> Result<String, String> { let r = l.run(json!([act("random_variable", p)]), json!({}), &["r"]); r.result.map(|()| r.vars[0].clone()) };
        let n: i64 = get(json!({ "variable": "r", "mode": "integer", "min": 5, "max": 7 }))?.parse().map_err(|e| format!("{e}"))?;
        ensure((5..=7).contains(&n), format!("{n} is not in 5..7"))?;
        let f: f64 = get(json!({ "variable": "r", "mode": "float", "min": 1, "max": 2 }))?.parse().map_err(|e| format!("{e}"))?;
        ensure((1.0..=2.0).contains(&f), format!("{f} is not in 1..2"))?;
        let id = get(json!({ "variable": "r", "mode": "uuid" }))?;
        ensure(id.len() == 36 && &id[14..15] == "4", id)
    });
}

/// The ids of the actions that ran inside of this one
fn inner(lab: &mut Lab, outer: Value, before: Value) -> Result<Vec<String>, String> {
    let run = lab.run(json!([outer]), before, &[]);
    run.result.clone()?;
    Ok(run.started().iter().skip(1).map(|s| s.to_string()).collect())
}

fn mark(id: &str) -> Value { json!({ "id": id, "type": "comment", "params": {} }) }

fn flow(lab: &mut Lab) {
    let count = |v: &str| act("set_variable_calc", json!({ "variable": v, "expression": format!("%{v}% + 1") }));
    let block = |kind: &str, params: Value, children: Value| json!({ "id": kind, "type": kind, "params": params, "children": children });
    lab.works("if_then_else", |l| {
        set_clipboard_text("clip text")?;
        prepare(false);
        for (condition, want) in [
            (json!({ "type": "true" }), "then"),
            (json!({ "type": "variable_equals", "variable": "a", "value": "1" }), "then"), (json!({ "type": "variable_equals", "variable": "a", "value": "2" }), "else"),
            (json!({ "type": "variable_contains", "variable": "b", "value": "ell" }), "then"), (json!({ "type": "variable_contains", "variable": "b", "value": "x" }), "else"),
            (json!({ "type": "variable_is_empty", "variable": "none" }), "then"), (json!({ "type": "variable_not_empty", "variable": "b" }), "then"),
            (json!({ "type": "clipboard_contains", "value": "text" }), "then"), (json!({ "type": "clipboard_equals", "value": "text" }), "else"),
            (json!({ "type": "window_title_contains", "value": "kf target" }), "then"), (json!({ "type": "window_title_contains", "value": "nope" }), "else"),
            (json!({ "type": "app_is_running", "value": "kf-target.exe" }), "then"), (json!({ "type": "app_is_running", "value": "not-there.exe" }), "else"),
            (json!({ "type": "file_exists", "value": exe() }), "then"), (json!({ "type": "file_exists", "value": path("no") }), "else"),
        ] {
            let action = json!({ "id": "i", "type": "if_then_else", "params": { "condition": condition }, "thenActions": [mark("then")], "elseActions": [mark("else")] });
            let got = inner(l, action, json!({ "a": "1", "b": "hello" }))?;
            ensure(got == [want], format!("{condition} ran {got:?}"))?;
        }
        Ok(())
    });
    lab.works("repeat", |l| { let r = l.run(json!([block("repeat", json!({ "count": 3, "variable": "i" }), json!([act("append_variable", json!({ "variable": "s", "text": "%i%" }))]))]), json!({}), &["s"]); r.result?; same(&r.vars[0], "123") });
    for kind in ["while_loop", "until_loop"] {
        lab.works(kind, |l| {
            // While n contains 0 / until n is 3
            let condition = if kind == "while_loop" { json!({ "type": "variable_contains", "variable": "s", "value": "go" }) } else { json!({ "type": "variable_equals", "variable": "n", "value": "3" }) };
            let stop = json!({ "id": "i", "type": "if_then_else", "params": { "condition": { "type": "variable_equals", "variable": "n", "value": "3" } }, "thenActions": [act("set_variable", json!({ "variable": "s", "value": "end" }))] });
            let r = l.run(json!([block(kind, json!({ "condition": condition, "maxIterations": 50 }), json!([count("n"), stop]))]), json!({ "n": "0", "s": "go" }), &["n"]);
            r.result?; same(&r.vars[0], "3")?;
            let never = json!({ "type": "variable_equals", "variable": "s", "value": if kind == "while_loop" { "go" } else { "never" } });
            let r = l.run(json!([block(kind, json!({ "condition": never, "maxIterations": 5 }), json!([count("n")]))]), json!({ "n": "0", "s": "go" }), &["n"]);
            r.result?; same(&r.vars[0], "5")
        });
    }
    lab.works("for_each", |l| {
        std::fs::create_dir_all(path("each")).unwrap();
        std::fs::write(path("each/one.txt"), "").unwrap();
        for (source, value, want) in [("lines", "a\nb".to_string(), "[a][b]".to_string()), ("list_items", "a, b,c".into(), "[a][b][c]".into()), ("files_in_folder", path("each"), format!("[{}]", path("each") + r"\one.txt"))] {
            let r = l.run(json!([block("for_each", json!({ "source": source, "value": value, "variable": "item" }), json!([act("append_variable", json!({ "variable": "s", "text": "[%item%]" }))]))]), json!({}), &["s"]);
            r.result?; same(r.vars[0].as_str(), want.as_str())?;
        }
        Ok(())
    });
    lab.works("try_catch", |l| {
        let run = l.run(json!([{ "id": "t", "type": "try_catch", "params": {}, "thenActions": [act("throw", json!({ "message": "oops" })), mark("never")], "elseActions": [act("set_variable", json!({ "variable": "e", "value": "%__error%" }))] }]), json!({}), &["e"]);
        run.result?; same(&run.vars[0], "oops")
    });
    lab.works("throw", |l| same(l.one("throw", json!({ "message": "my text" })).err(), Some("my text".to_string())));
    lab.works("assert", |l| {
        l.one("assert", json!({ "condition": { "type": "true" }, "message": "m" }))?;
        same(l.one("assert", json!({ "condition": { "type": "file_exists", "value": path("no") }, "message": "m" })).err(), Some("m".to_string()))
    });
    lab.works("cancel_macro", |l| { let r = l.run(json!([act("cancel_macro", json!({})), mark("never")]), json!({}), &[]); ensure(r.cancelled && !r.started().contains(&"never"), format!("{:?}", r.events)) });
    lab.works("comment", |l| l.one("comment", json!({ "text": "x" })).map(|_| ()));
    lab.works("group", |l| same(inner(l, block("group", json!({ "name": "g" }), json!([mark("a"), mark("b")])), json!({}))?, ["a", "b"]));
    lab.works("switch_case", |l| {
        for (value, want) in [("one", "1"), ("two", "2"), ("other", "default")] {
            let action = block("switch_case", json!({ "variable": "v", "cases": [{ "value": "one" }, { "value": "two" }, { "value": "" }] }), json!([mark("1"), mark("2"), mark("default")]));
            same(inner(l, action, json!({ "v": value }))?, [want])?;
        }
        Ok(())
    });
    lab.works("pause_until", |l| {
        let file = path("later");
        let writer = { let file = file.clone(); std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(600)); std::fs::write(file, "").unwrap(); }) };
        let wait = |timeout: u32, file: &str| json!({ "condition": { "type": "file_exists", "value": file }, "timeout": timeout, "checkInterval": 50 });
        let run = l.one("pause_until", wait(8000, &file))?;
        writer.join().unwrap();
        ensure((500..3000).contains(&run.took.as_millis()), format!("took {:?}", run.took))?;
        let run = l.one("pause_until", wait(300, &path("no")))?;
        ensure((300..2000).contains(&run.took.as_millis()), format!("timeout took {:?}", run.took))
    });
    let skipping = |jump: &str| block("repeat", json!({ "count": 3, "variable": "i" }), json!([act("append_variable", json!({ "variable": "s", "text": "%i%" })),
        { "id": "i", "type": "if_then_else", "params": { "condition": { "type": "variable_equals", "variable": "i", "value": "2" } }, "thenActions": [act(jump, json!({}))] }, act("append_variable", json!({ "variable": "s", "text": "." }))]));
    for (kind, want) in [("break_from_loop", "1.2"), ("continue_loop", "1.23.")] {
        lab.works(kind, |l| { let r = l.run(json!([skipping(kind)]), json!({}), &["s"]); r.result?; same(&r.vars[0], want) });
    }
    lab.works("retry_this_loop", |l| {
        // The second pass fails once and is done again
        let once = json!({ "id": "i", "type": "if_then_else", "params": { "condition": { "type": "variable_equals", "variable": "s", "value": "12" } }, "thenActions": [act("retry_this_loop", json!({}))] });
        let r = l.run(json!([block("repeat", json!({ "count": 3, "variable": "i" }), json!([act("append_variable", json!({ "variable": "s", "text": "%i%" })), once]))]), json!({}), &["s"]);
        r.result?; same(&r.vars[0], "1223")
    });
    lab.works("import_error", |l| l.one("import_error", json!({ "originalType": "x" })).map(|_| ()));
    lab.note("import_error", "Platzhalter, wird übersprungen");

    lab.stub("set_action_delay", "wird gespeichert, aber nie angewendet", |l| {
        let run = l.run(json!([act("set_action_delay", json!({ "delay": 400 })), mark("a"), mark("b")]), json!({}), &[]);
        ensure(run.took.as_millis() >= 400, "no delay")
    });
    for (kind, params) in [("execute_macro", json!({ "macroName": "no such macro" })), ("execute_subroutine", json!({ "subroutineName": "no such macro" }))] {
        lab.stub(kind, "ruft kein Makro auf und meldet trotzdem Erfolg", |l| match l.one(kind, params) { Err(_) => Ok(()), Ok(r) => ensure(r.event("trigger_macro_request").is_some(), "nothing happened") });
    }
    lab.stub("return_from_subroutine", "beendet das Makro, der Wert kommt nirgends an", |l| {
        let r = l.run(json!([act("return_from_subroutine", json!({ "returnValue": "x" }))]), json!({}), &[]);
        ensure(r.events.iter().any(|(_, d)| d.to_string().contains("\"x\"")), "value lost")
    });
    lab.stub("semaphore_lock", "sperrt nichts", |l| { let lock = act("semaphore_lock", json!({ "semaphoreName": "s", "timeout": 300 })); let r = l.run(json!([lock, lock]), json!({}), &[]); ensure(r.took.as_millis() >= 300 || r.result.is_err(), "no lock") });
    lab.stub("semaphore_unlock", "gibt nichts frei", |l| ensure(l.one("semaphore_unlock", json!({ "semaphoreName": "never locked" })).is_err(), "no error"));
    lab.stub("debugger_breakpoint", "hält nirgends an, auch nicht beim Debuggen", |_| Err("see debug_executor.rs".into()));
    lab.stub("clear_typed_string_buffer", "Ereignis ohne Empfänger", |l| { let r = l.one("clear_typed_string_buffer", json!({}))?; ensure(r.event("clear_typed_string_buffer").is_none(), "only an event") });
    lab.stub("activate_neural_network", "die Engine kennt diese Action nicht", |l| l.one("activate_neural_network", json!({})).map(|_| ()));

    // The page carries these out. That it does was checked in the running app.
    for (kind, params, event, data) in [
        ("trigger_macro_by_name", json!({ "macroName": "x" }), "trigger_macro_request", json!({ "macroName": "x", "macro_id": "m" })),
        ("cancel_specific_macro", json!({ "macroName": "x" }), "cancel_macro_request", json!({ "macroName": "x", "macro_id": "m" })),
        ("cancel_all_macros", json!({}), "cancel_all_macros", json!({ "macro_id": "m" })),
        ("cancel_other_macros", json!({}), "cancel_other_macros", json!({ "macro_id": "m" })),
        ("enable_disable_macro", json!({ "macroName": "x", "enabled": false }), "set_macro_enabled", json!({ "macroName": "x", "enabled": false, "macro_id": "m" })),
    ] {
        lab.works(kind, |l| { let r = l.one(kind, params)?; same(r.event(event), Some(&data)) });
    }
}

fn files(lab: &mut Lab) {
    let fresh = |name: &str, text: &str| std::fs::write(path(name), text).unwrap();
    std::fs::create_dir_all(path("a b/sub")).unwrap();
    std::fs::write(path("a b/sub/x.txt"), "x").unwrap();
    fresh("in.txt", "Grüße €\nzwei");

    lab.works("write_file", |l| {
        l.one("write_file", json!({ "path": path("w.txt"), "text": "ä\nb", "append": false }))?;
        l.one("write_file", json!({ "path": path("w.txt"), "text": "+", "append": true }))?;
        same(read("w.txt"), "ä\nb+")
    });
    lab.works("read_file", |l| vars(l, "read_file", json!({ "path": path("in.txt"), "variable": "f" }), json!({}), &[("f", "Grüße €\nzwei")]));
    lab.works("copy_file", |l| {
        l.one("copy_file", json!({ "source": path("in.txt"), "destination": path("copy.txt") }))?;
        same(read("copy.txt"), read("in.txt"))?;
        l.one("copy_file", json!({ "source": path("a b"), "destination": path("folder copy") }))?;
        same(read("folder copy/sub/x.txt"), "x")
    });
    lab.works("move_file", |l| { fresh("m.txt", "m"); l.one("move_file", json!({ "source": path("m.txt"), "destination": path("moved.txt") }))?; ensure(!exists("m.txt") && read("moved.txt") == "m", "not moved") });
    lab.works("rename_file", |l| { fresh("r.txt", "r"); l.one("rename_file", json!({ "path": path("r.txt"), "newName": "new.txt" }))?; ensure(!exists("r.txt") && read("new.txt") == "r", "not renamed") });
    lab.works("duplicate_file", |l| { vars(l, "duplicate_file", json!({ "path": path("in.txt"), "variable": "d" }), json!({}), &[("d", &path("in_copy1.txt"))])?; same(read("in_copy1.txt"), read("in.txt")) });
    lab.works("create_folder", |l| { l.one("create_folder", json!({ "path": path("new/deep") }))?; ensure(exists("new/deep"), "no folder") });
    lab.works("create_unique_file", |l| {
        vars(l, "create_unique_file", json!({ "path": path("u.txt"), "variable": "u" }), json!({}), &[("u", &path("u.txt"))])?;
        vars(l, "create_unique_file", json!({ "path": path("u.txt"), "variable": "u" }), json!({}), &[("u", &path("u_1.txt"))])?;
        ensure(exists("u_1.txt"), "no file")
    });
    lab.works("get_file_attribute", |l| {
        let get = |l: &mut Lab, file: &str, attribute: &str| { let r = l.run(json!([act("get_file_attribute", json!({ "path": path(file), "attribute": attribute, "variable": "x" }))]), json!({}), &["x"]); r.result.map(|()| r.vars[0].clone()).map_err(|e| format!("{attribute} of {file}: {e}")) };
        same(get(l, "in.txt", "size")?, std::fs::metadata(path("in.txt")).unwrap().len().to_string())?;
        for (file, attribute, want) in [("in.txt", "is_file", "true"), ("in.txt", "is_dir", "false"), ("in.txt", "exists", "true"), ("no", "exists", "false")] { same(get(l, file, attribute)?, want)?; }
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
        for attribute in ["modified", "created"] { let t: u64 = get(l, "in.txt", attribute)?.parse().map_err(|e| format!("{e}"))?; ensure(now.abs_diff(t) < 600, format!("{attribute} is {t}"))?; }
        Ok(())
    });
    lab.stub("set_file_attribute", "ändert nichts an der Datei", |l| {
        fresh("attr.txt", "");
        l.one("set_file_attribute", json!({ "path": path("attr.txt"), "attribute": "readonly", "value": "true" }))?;
        ensure(std::fs::metadata(path("attr.txt")).unwrap().permissions().readonly(), "still writable")
    });
    lab.works("delete_file", |l| { fresh("del.txt", ""); l.one("delete_file", json!({ "path": path("del.txt") }))?; ensure(!exists("del.txt"), "still there")?; ensure(l.one("delete_file", json!({ "path": path("del.txt") })).is_err(), "no error for a missing file") });
    lab.works("recursive_delete", |l| { l.one("recursive_delete", json!({ "path": path("folder copy") }))?; ensure(!exists("folder copy") && exists("a b/sub/x.txt"), "wrong folder") });
    lab.works("trash_file", |l| {
        fresh("trash me.txt", "t");
        std::fs::create_dir_all(path("trash folder")).unwrap();
        for name in ["trash me.txt", "trash folder"] {
            l.one("trash_file", json!({ "path": path(name) })).map_err(|e| format!("{name}: {}", e.lines().next().unwrap_or("")))?;
            ensure(!exists(name), format!("{name} is still there"))?;
            ensure(take_out_of_bin(&path(name)), format!("{name} is not in the recycle bin"))?;
        }
        Ok(())
    });
    lab.works("open_file", |l| {
        let out = path("opened.txt");
        with_class("kftest.file", &[("shell\\open\\command", &format!("\"{}\" --open \"{out}\" \"%1\"", exe()))], || with_class(".kftest", &[("", "kftest.file")], || {
            fresh("doc ä.kftest", "");
            l.one("open_file", json!({ "path": path("doc ä.kftest") }))?;
            ensure(wait_for(8.0, || read("opened.txt").ends_with("doc ä.kftest")), format!("opened {}", read("opened.txt")))
        }))
    });
    lab.works("reveal_file", |l| {
        l.one("reveal_file", json!({ "path": path("a b/sub/x.txt").replace('/', "\\") }))?;
        let explorer = |t: &str, c: &str| c == "CabinetWClass" && t.starts_with("sub");
        let shown = wait_for(12.0, || find(explorer).is_some());
        let title = find(|_, c| c == "CabinetWClass").map(text_of);
        if let Some(h) = find(explorer) { close(h); }
        ensure(shown, format!("explorer shows {title:?}"))
    });
}

/// Delete our own file from the recycle bin again. False if it is not there.
fn take_out_of_bin(original: &str) -> bool {
    let name: Vec<u8> = original.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let Ok(users) = std::fs::read_dir(r"C:\$Recycle.Bin") else { return false };
    for entry in users.flatten().filter_map(|u| std::fs::read_dir(u.path()).ok()).flatten().flatten() {
        let info = entry.file_name().to_string_lossy().into_owned();
        let Some(rest) = info.strip_prefix("$I") else { continue };
        if std::fs::read(entry.path()).is_ok_and(|d| d.windows(name.len()).any(|w| w == name)) {
            let data = entry.path().with_file_name(format!("$R{rest}"));
            let _ = if data.is_dir() { std::fs::remove_dir_all(&data) } else { std::fs::remove_file(&data) };
            let _ = std::fs::remove_file(entry.path());
            return true;
        }
    }
    false
}

/// Register a file type or protocol of our own for the time of a check
fn with_class<T>(name: &str, values: &[(&str, &str)], body: impl FnOnce() -> T) -> T {
    let root = format!(r"HKCU\Software\Classes\{name}");
    let reg = |args: &[&str]| { Command::new("reg").args(args).creation_flags(0x0800_0000).output().unwrap(); };
    for (key, value) in values {
        let key = if key.is_empty() { root.clone() } else { format!(r"{root}\{key}") };
        reg(&["add", &key, "/ve", "/d", value, "/f"]);
    }
    let result = body();
    reg(&["delete", &root, "/f"]);
    result
}

fn clipboard(lab: &mut Lab) {
    lab.works("set_clipboard_text", |l| { l.one("set_clipboard_text", json!({ "text": "Grüße €\n😀" }))?; same(clip(), "Grüße €\n😀") });
    lab.works("copy", |l| { set_clipboard_text("old")?; prepare(true); l.one("copy", json!({}))?; wait_for(2.0, || clip() != "old"); same(clip(), "Hello World") });
    lab.works("cut", |l| { set_clipboard_text("old")?; prepare(true); l.one("cut", json!({}))?; logged("text ")?; same(clip(), "Hello World") });
    lab.works("paste", |l| { set_clipboard_text("pasted ä")?; prepare(false); l.one("paste", json!({}))?; logged("text pasted ä") });
    lab.works("filter_clipboard", |l| {
        for (filter, before, after) in [
            ("uppercase", "aß", "ASS"), ("lowercase", "ÄB", "äb"), ("trim", "  a ", "a"), ("sort_lines", "b\na", "a\nb"), ("reverse_lines", "1\n2", "2\n1"),
            ("remove_duplicate_lines", "a\nb\na", "a\nb"), ("url_encode", "a ü", "a%20%C3%BC"), ("url_decode", "a%20%C3%BC", "a ü"),
        ] {
            set_clipboard_text(before)?;
            l.one("filter_clipboard", json!({ "filter": filter }))?;
            ensure(clip() == after, format!("{filter} makes {:?}, want {after:?}", clip()))?;
        }
        Ok(())
    });
    lab.works("named_clipboard_save", |l| { set_clipboard_text("keep")?; l.one("named_clipboard_save", json!({ "clipboardName": "n" })).map(|_| ()) });
    lab.works("named_clipboard_restore", |l| { set_clipboard_text("other")?; l.one("named_clipboard_restore", json!({ "clipboardName": "n" }))?; same(clip(), "keep") });
    lab.works("search_replace_clipboard", |l| {
        set_clipboard_text("a.b")?; l.one("search_replace_clipboard", json!({ "search": ".", "replace": "-", "regex": false }))?; same(clip(), "a-b")?;
        set_clipboard_text("12-34")?; l.one("search_replace_clipboard", json!({ "search": "(\\d+)-(\\d+)", "replace": "$2/$1", "regex": true }))?; same(clip(), "34/12")
    });
    lab.works("remove_clipboard_flavors", |l| {
        let rtf = unsafe { RegisterClipboardFormatW("Rich Text Format\0".encode_utf16().collect::<Vec<_>>().as_ptr()) };
        Command::new(exe()).arg("--rtf").status().unwrap();
        ensure(has_format(rtf), "the test could not copy formatted text")?;
        l.one("remove_clipboard_flavors", json!({}))?;
        ensure(!has_format(rtf), "still formatted")?; same(clip(), "bold")
    });
    lab.works("display_clipboard", |l| { set_clipboard_text("show me")?; l.one("display_clipboard", json!({}))?; overlay() });
    lab.stub("set_clipboard_to_image", "ändert die Zwischenablage nicht", |l| { set_clipboard_text("old")?; l.one("set_clipboard_to_image", json!({ "imagePath": path("no.bmp") }))?; ensure(has_format(CF_DIB), "no image") });
    lab.stub("set_clipboard_to_file_ref", "ändert die Zwischenablage nicht", |l| { set_clipboard_text("old")?; l.one("set_clipboard_to_file_ref", json!({ "path": exe() }))?; ensure(has_format(CF_HDROP), "no file") });
    lab.stub("set_clipboard_to_past", "es gibt keinen Verlauf", |l| { set_clipboard_text("first")?; set_clipboard_text("second")?; l.one("set_clipboard_to_past", json!({ "index": 1 }))?; same(clip(), "first") });
    lab.stub("apply_style_to_clipboard", "ändert die Zwischenablage nicht", |l| {
        set_clipboard_text("plain")?; l.one("apply_style_to_clipboard", json!({ "bold": true }))?;
        ensure(has_format(unsafe { RegisterClipboardFormatW("Rich Text Format\0".encode_utf16().collect::<Vec<_>>().as_ptr()) }), "not formatted")
    });
}

/// The text window of display_text appears and goes away again
fn overlay() -> Check {
    let shown = |_: &str, class: &str| class.starts_with("HwndWrapper[");
    ensure(wait_for(10.0, || find(shown).is_some()), "no window with the text")?;
    ensure(wait_for(8.0, || find(shown).is_none()), "the window stays")
}

fn input(lab: &mut Lab) {
    lab.works("type_keystroke", |l| {
        prepare(false); l.one("type_keystroke", json!({ "key": "A", "modifiers": ["shift"] }))?; logged("text A")?;
        prepare(true); l.one("type_keystroke", json!({ "key": "DELETE", "modifiers": [] }))?; logged("text ")?; logged("keyup Delete")
    });
    lab.works("type_text", |l| { prepare(false); l.one("type_text", json!({ "text": "Grüße, 1€ <%x%> 😀" }))?; logged("text Grüße, 1€ <%x%> 😀") });
    lab.works("insert_text_by_pasting", |l| { set_clipboard_text("before")?; prepare(false); l.one("insert_text_by_pasting", json!({ "text": "a\nü" }))?; logged("text a\nü").or_else(|_| ensure(log_of(TITLE).contains("text a"), log_of(TITLE)))?; same(clip(), "before") });
    // A plain spot on the panel of the target
    let spot = || { let r = rect(window(TITLE)); (r.left + 60, r.top + 330) };
    lab.works("move_click_mouse", |l| {
        let (x, y) = spot();
        for (button, click, want) in [("left", "single", "down Left"), ("right", "single", "down Right"), ("middle", "single", "down Middle"), ("left", "double", "double Left")] {
            std::thread::sleep(Duration::from_millis(600)); // No double click with the one before
            prepare(false);
            l.one("move_click_mouse", json!({ "x": x, "y": y, "button": button, "clickType": click, "relative": false }))?;
            ensure(wait_for(3.0, || log_of(TITLE).contains(want)), format!("{button} {click}: {}", log_of(TITLE)))?;
        }
        prepare(false);
        l.one("move_click_mouse", json!({ "x": x + 30, "y": y, "button": "left", "clickType": "none", "relative": false }))?;
        same(cursor(), (x + 30, y))?;
        ensure(!log_of(TITLE).contains("down"), "“move only” clicked")?;
        l.one("move_click_mouse", json!({ "x": -10, "y": 5, "button": "left", "clickType": "none", "relative": true }))?;
        ensure(cursor() == (x + 20, y + 5), format!("relative: pointer at {:?}, want {:?}", cursor(), (x + 20, y + 5)))
    });
    lab.works("press_button", |l| {
        prepare(false); let (x, y) = spot(); crate::input::mouse::move_to(x, y)?;
        l.run(json!([act("press_button", json!({ "button": "right", "action": "down" })), act("press_button", json!({ "button": "right", "action": "up" }))]), json!({}), &[]).result?;
        ensure(wait_for(3.0, || log_of(TITLE).contains("down Right") && log_of(TITLE).contains("up Right")), log_of(TITLE))
    });
    lab.works("scroll_wheel", |l| {
        prepare(false); let (x, y) = spot(); crate::input::mouse::move_to(x, y)?;
        l.one("scroll_wheel", json!({ "direction": "up", "amount": 1 }))?; logged("wheel 120")?;
        l.one("scroll_wheel", json!({ "direction": "down", "amount": 1 }))?; logged("wheel -120")
    });
    lab.works("pause", |l| { let r = l.one("pause", json!({ "duration": 400 }))?; ensure((400..1500).contains(&r.took.as_millis()), format!("{:?}", r.took)) });
    lab.stub("type_modifiers", "wartet nur, drückt keine Taste", |l| { prepare(false); l.one("type_modifiers", json!({ "modifiers": ["shift"], "duration": 100 }))?; ensure(wait_for(0.5, || log_of(TITLE).contains("key ShiftKey")), "no key") });
    lab.stub("simulate_hardware_key", "sendet keine Taste", |l| { prepare(false); l.one("simulate_hardware_key", json!({ "scanCode": 30, "action": "press" }))?; ensure(wait_for(0.5, || log_of(TITLE).contains("scan 30")), "no key") });
    for (kind, key) in [("media_play_pause", "MediaPlayPause"), ("media_next_track", "MediaNextTrack"), ("media_prev_track", "MediaPreviousTrack"), ("media_stop", "MediaStop")] {
        lab.works(kind, |l| { prepare(false); l.one(kind, json!({}))?; ensure(wait_for(3.0, || log_of(TITLE).contains(&format!("keyup {key}"))), log_of(TITLE)) });
        lab.note(kind, "die Taste kommt an, ein Player lief nicht");
    }
}

fn cursor() -> (i32, i32) { unsafe { let mut p = std::mem::zeroed(); GetCursorPos(&mut p); (p.x, p.y) } }

fn windows(lab: &mut Lab) {
    let (w, h) = screen();
    let op = |operation: &str, more: Value| { let mut p = json!({ "windowTitle": "kf oth", "operation": operation }); p.as_object_mut().unwrap().extend(more.as_object().unwrap().clone()); p };
    lab.works("manipulate_window", |l| {
        l.one("manipulate_window", op("move", json!({ "x": 300, "y": 120 })))?; same(place(OTHER), (300, 120, 520, 420))?;
        l.one("manipulate_window", op("resize", json!({ "width": 600, "height": 400 })))?; same(place(OTHER), (300, 120, 600, 400))?;
        l.one("manipulate_window", op("maximize", json!({})))?; ensure(unsafe { IsZoomed(window(OTHER)) } != 0, "not maximized")?;
        l.one("manipulate_window", op("minimize", json!({})))?; ensure(unsafe { IsIconic(window(OTHER)) } != 0, "not minimized")?;
        l.one("manipulate_window", op("restore", json!({})))?;
        l.one("manipulate_window", op("restore", json!({})))?; same(place(OTHER), (300, 120, 600, 400))?;
        l.one("manipulate_window", op("center", json!({})))?; same(place(OTHER), ((w - 600) / 2, (h - 400) / 2, 600, 400))?;
        l.one("manipulate_window", op("fullscreen", json!({})))?; same(place(OTHER), (0, 0, w, h))?;
        // Without a title the window in front is meant
        unsafe { ShowWindow(window(OTHER), SW_RESTORE) }; l.one("bring_window_to_front", json!({ "windowTitle": OTHER }))?;
        l.one("manipulate_window", json!({ "windowTitle": "", "operation": "maximize" }))?; ensure(unsafe { IsZoomed(window(OTHER)) } != 0, "without a title: not the window in front")?;
        l.one("manipulate_window", op("restore", json!({})))?;
        l.open("KF Close", 500, 300, false);
        l.one("manipulate_window", json!({ "windowTitle": "KF Close", "operation": "close" }))?;
        ensure(wait_for(3.0, || window("KF Close").is_null()), "not closed")
    });
    lab.works("move_window", |l| { l.one("move_window", json!({ "windowTitle": OTHER, "x": 420, "y": 180 }))?; let p = place(OTHER); same((p.0, p.1), (420, 180)) });
    lab.works("resize_window", |l| { l.one("resize_window", json!({ "windowTitle": OTHER, "width": 520, "height": 420 }))?; same(place(OTHER), (420, 180, 520, 420)) });
    for kind in ["bring_window_to_front", "select_window"] {
        lab.works(kind, |l| {
            prepare(false); comes_to_front(TITLE)?;
            l.one(kind, json!({ "windowTitle": "kf oth" }))?; comes_to_front(OTHER)?;
            prepare(false); unsafe { ShowWindow(window(OTHER), SW_MINIMIZE) };
            l.one(kind, json!({ "windowTitle": OTHER }))?; comes_to_front(OTHER)
        });
    }
    lab.works("activate_app", |l| {
        prepare(false); l.one("activate_app", json!({ "appName": OTHER }))?; comes_to_front(OTHER)?;
        let _ = std::fs::remove_file(path("started.txt"));
        l.one("activate_app", json!({ "appName": exe() }))?;
        ensure(wait_for(5.0, || exists("started.txt")), "a program that is not running was not started")?;
        // The form offers “Window title or process name”
        prepare(false); std::fs::copy(exe(), path("kf-named.exe")).unwrap(); l.open_exe(&path("kf-named.exe"), "Some title", 500, 250, false);
        prepare(false); let r = l.one("activate_app", json!({ "appName": "kf-named.exe" }));
        r.map_err(|e| format!("by process name: {e}"))?; comes_to_front("Some title")
    });
    lab.works("hide_app", |l| {
        let visible = || unsafe { IsWindowVisible(window(OTHER)) != 0 };
        let small = || unsafe { IsIconic(window(OTHER)) != 0 };
        for (action, ok) in [("minimize", &small as &dyn Fn() -> bool), ("restore", &|| !small()), ("hide", &|| !visible()), ("show", &visible)] {
            l.one("hide_app", json!({ "appName": OTHER, "action": action }))?; ensure(wait_for(2.0, ok), format!("{action} did not work"))?;
        }
        Ok(())
    });
    for kind in ["activate_last_app", "activate_next_app"] {
        lab.works(kind, |l| {
            unsafe { SetForegroundWindow(window(OTHER)) }; std::thread::sleep(Duration::from_millis(200));
            prepare(false); comes_to_front(TITLE)?;
            l.one(kind, json!({}))?;
            ensure(wait_for(3.0, || text_of(front()) != TITLE && !text_of(front()).is_empty()), "the window in front did not change")
        });
    }
    lab.note("activate_next_app", "dasselbe wie activate_last_app");
    lab.stub("hide_other_apps", "minimiert nichts", |l| { prepare(false); l.one("hide_other_apps", json!({}))?; ensure(wait_for(0.7, || unsafe { IsIconic(window(OTHER)) } != 0), "still open") });
    let desktop = || ["WorkerW", "Progman"].contains(&class_of(front()).as_str()) || unsafe { IsIconic(window(OTHER)) != 0 };
    lab.works("hide_all_apps", |l| { prepare(false); l.one("hide_all_apps", json!({}))?; ensure(wait_for(3.0, desktop), format!("“{}” is in front", text_of(front()))) });
    lab.works("show_all_apps", |l| {
        l.one("show_all_apps", json!({}))?;
        ensure(wait_for(3.0, || !desktop()), "the windows did not come back")?;
        // “Restore all minimized windows”, also those the user minimized
        unsafe { ShowWindow(window(OTHER), SW_MINIMIZE) }; std::thread::sleep(Duration::from_millis(400));
        l.one("show_all_apps", json!({}))?;
        let back = wait_for(2.0, || unsafe { IsIconic(window(OTHER)) == 0 && !["WorkerW", "Progman"].contains(&class_of(front()).as_str()) });
        if !back { let _ = l.one("hide_all_apps", json!({})); unsafe { ShowWindow(window(OTHER), SW_RESTORE) }; }
        ensure(back, "minimizes everything if a window was minimized on its own")
    });
    lab.works("quit_app", |l| {
        std::fs::copy(exe(), path("kf-quit.exe")).unwrap();
        for force in [false, true] {
            l.open_exe(&path("kf-quit.exe"), "KF Quit", 500, 300, false);
            l.one("quit_app", json!({ "appName": "kf-quit.exe", "force": force }))?;
            ensure(wait_for(3.0, || window("KF Quit").is_null()), format!("still open, force {force}"))?;
        }
        ensure(l.one("quit_app", json!({ "appName": "kf-quit.exe", "force": false })).is_err(), "no error if it is not running")
    });
    lab.works("click_ui_element", |l| {
        for (name, kind, app, want) in [("Press me", "button", TITLE, "button"), ("Tick me", "checkbox", "KF Tar", "check True"), ("Press me", "button", "", "button")] {
            prepare(false);
            l.one("click_ui_element", json!({ "elementName": name, "elementType": kind, "appName": app })).map_err(|e| format!("{name} in “{app}”: {e}"))?;
            logged(want).map_err(|e| format!("{name} in “{app}”: {e}"))?;
        }
        Ok(())
    });
    lab.works("select_menu_item", |l| { prepare(false); l.one("select_menu_item", json!({ "menuPath": "Tools > Do it", "appName": TITLE }))?; logged("menu") });
}

fn prompts(lab: &mut Lab) {
    lab.works("prompt_for_input", |l| { l.answer = json!("Änne"); vars(l, "prompt_for_input", json!({ "title": "t", "message": "m", "defaultValue": "d", "variable": "x" }), json!({}), &[("x", "Änne")]) });
    lab.works("prompt_with_list", |l| {
        l.answer = json!("two");
        // The form stores the items as text with one item per line
        let r = l.run(json!([act("prompt_with_list", json!({ "title": "t", "items": "one\ntwo\n", "variable": "x" }))]), json!({}), &["x"]);
        r.result.clone()?; same(&r.vars[0], "two")?; same(&r.event("prompt_request").unwrap()["items"], &json!(["one", "two"]))
    });
    for (kind, what) in [("prompt_for_file", "fragt nur mit einem Textfeld, ohne Dateiauswahl"), ("custom_html_prompt", "zeigt ein Textfeld statt des HTML"), ("prompt_for_screen_rectangle", "zeigt ein Textfeld statt einer Auswahl auf dem Bildschirm")] {
        // The answer arrives, but the page knows only text and list
        lab.stub(kind, what, |l| { l.answer = json!("x"); vars(l, kind, json!({ "title": "t", "html": "<b>x</b>", "variable": "x" }), json!({}), &[("x", "x")])?; Err("PromptDialog.tsx shows a text field".into()) });
    }
    lab.stub("display_progress", "Ereignis ohne Empfänger", |l| { let r = l.one("display_progress", json!({ "title": "t", "progress": 5, "operation": "show" }))?; ensure(r.event("display_progress").is_none(), "only an event") });
}

fn execute(lab: &mut Lab) {
    lab.works("execute_shell_script", |l| {
        for (shell, script, want) in [("powershell", "Write-Output \"ä %n%\"; (Get-Location).Path", format!("ä 5\r\n{ROOT}")), ("cmd", "@echo %n%& cd", format!("5\r\n{ROOT}"))] {
            let r = l.run(json!([act("execute_shell_script", json!({ "script": script, "shell": shell, "timeout": 20000, "workingDirectory": ROOT, "variable": "out" }))]), json!({ "n": "5" }), &["out"]);
            r.result?; ensure(r.vars[0].trim().replace("\r\n", "\n") == want.replace("\r\n", "\n"), format!("{shell}: {:?}", r.vars[0]))?;
        }
        ensure(l.one("execute_shell_script", json!({ "script": "exit 3", "shell": "powershell", "timeout": 20000 })).is_err(), "exit code ignored")
    });
    lab.works("execute_javascript", |l| {
        let r = l.run(json!([act("execute_javascript", json!({ "script": "return [1,2].map(x => x * 2).join('ä')", "timeout": 5000, "variable": "j" }))]), json!({}), &["j"]);
        r.result?; same(&r.vars[0], "2ä4")
    });
}

fn image(lab: &mut Lab) {
    let r = rect(window(TITLE));
    prepare(false);
    // Where the target shows its pattern
    let client = unsafe { let mut p = winapi::shared::windef::POINT { x: 310, y: 260 }; ClientToScreen(window(TITLE), &mut p); p };
    let part = json!({ "x": client.x, "y": client.y, "width": 60, "height": 40 });
    lab.works("capture_screen", |l| {
        l.one("capture_screen", json!({ "savePath": path("part.bmp"), "region": part }))?;
        let image = crate::windows::screen_capture::load_bmp(&path("part.bmp"))?;
        same((image.width, image.height), (60, 40))?;
        ensure(image.pixels.chunks(4).collect::<std::collections::HashSet<_>>().len() > 10, "the picture is plain")?;
        l.one("capture_screen", json!({ "savePath": path("all.bmp") }))?;
        let image = crate::windows::screen_capture::load_bmp(&path("all.bmp"))?;
        same((image.width as i32, image.height as i32), screen())
    });
    lab.works("find_image_on_screen", |l| {
        let around = json!({ "x": r.left, "y": r.top, "width": 520, "height": 420 });
        let run = l.run(json!([act("find_image_on_screen", json!({ "imagePath": path("part.bmp"), "threshold": 0.95, "region": around, "clickResult": true, "variable": "p" }))]), json!({}), &["p"]);
        run.result?;
        ensure(wait_for(3.0, || log_of(TITLE).contains("down Left")), "no click")?;
        // The middle of the pattern, seen from the panel
        ensure(log_of(TITLE).contains("down Left 330,40"), format!("clicked beside the middle: {}, {}", run.vars[0], log_of(TITLE).lines().find(|l| l.starts_with("down")).unwrap_or("")))?;
        let run = l.run_for(json!([act("find_image_on_screen", json!({ "imagePath": path("part.bmp"), "threshold": 0.95, "variable": "p" }))]), json!({}), &["p"], 30.0);
        run.result.clone().map_err(|e| format!("whole screen: {e}"))?;
        ensure(run.took.as_secs() < 15, format!("whole screen took {:?}", run.took))
    });
    lab.works("ocr_screen_region", |l| {
        let label = json!({ "x": r.left + 8, "y": r.top + 195, "width": 480, "height": 70 });
        let run = l.run(json!([act("ocr_screen_region", json!({ "region": label, "language": "de", "variable": "t" }))]), json!({}), &["t"]);
        run.result?; ensure(run.vars[0].contains("Hello KeyFlow"), format!("read {:?}", run.vars[0]))
    });
    for kind in ["create_image", "resize_image", "resize_image_to_fit", "crop_image", "rotate_image", "flip_image", "trim_image", "composite_image", "draw_shape", "resize_canvas"] {
        lab.stub(kind, "Bildbearbeitung fehlt (B11)", |l| {
            let _ = std::fs::remove_file(path("out.bmp"));
            l.one(kind, json!({ "imagePath": path("part.bmp"), "basePath": path("part.bmp"), "overlayPath": path("part.bmp"), "savePath": path("out.bmp"), "width": 20, "height": 20, "maxWidth": 20, "maxHeight": 20 }))?;
            ensure(exists("out.bmp"), "no picture")
        });
    }
    lab.stub("get_image_size", "setzt immer 0 × 0 (B11)", |l| vars(l, "get_image_size", json!({ "imagePath": path("part.bmp"), "widthVariable": "w", "heightVariable": "h" }), json!({}), &[("w", "60"), ("h", "40")]));
    lab.stub("highlight_location", "Ereignis ohne Empfänger", |l| { let r = l.one("highlight_location", json!({ "x": 1, "y": 1 }))?; ensure(r.event("highlight_location").is_none(), "only an event") });
}

fn notify(lab: &mut Lab) {
    lab.works("alert", |l| {
        let closer = std::thread::spawn(|| { let seen = wait_for(15.0, || !window("KF Alert").is_null()); if seen { std::thread::sleep(Duration::from_millis(200)); close(window("KF Alert")); } seen });
        let run = l.one("alert", json!({ "title": "KF Alert", "message": "it's “ok”" }));
        ensure(closer.join().unwrap(), "no dialog")?; run.map(|_| ())
    });
    lab.works("display_text", |l| { l.one("display_text", json!({ "text": "it's ä", "duration": 800, "fontSize": 24 }))?; overlay() });
    lab.works("beep", |l| { let r = l.one("beep", json!({ "frequency": 500, "duration": 200 }))?; ensure(r.took.as_millis() >= 150, format!("{:?}", r.took)) });
    lab.note("beep", "Aufruf gelingt, Ton nicht hörbar geprüft");
    lab.works("speak_text", |l| { let r = l.one("speak_text", json!({ "text": "one two three four" }))?; ensure(r.took.as_millis() >= 1200, format!("{:?}", r.took)) });
    lab.note("speak_text", "Aufruf gelingt, Ton nicht hörbar geprüft");
    lab.works("play_sound", |l| {
        l.one("play_sound", json!({ "path": r"C:\Windows\Media\chimes.wav" }))?;
        ensure(l.one("play_sound", json!({ "path": path("no.wav") })).is_err(), "no error for a missing file")
    });
    lab.note("play_sound", "Aufruf gelingt, Ton nicht hörbar geprüft");
    lab.works("system_notification", |l| {
        let corner = || { let (w, h) = screen(); crate::windows::screen_capture::capture_screen(Some(crate::windows::screen_capture::ScreenRegion { x: w - 380, y: h - 260, width: 360, height: 180 })).unwrap().pixels };
        let before = corner();
        l.one("system_notification", json!({ "title": "KF Title", "message": "it's ok" }))?;
        let changed = |now: &[u8]| now.chunks(4).zip(before.chunks(4)).filter(|(a, b)| a != b).count() > 10_000;
        ensure(wait_for(4.0, || changed(&corner())), "no notification on the screen")
    });
    lab.stub("log", "schreibt nur in die Fehlerausgabe der Engine, nicht ins Protokoll", |l| {
        let r = l.one("log", json!({ "message": "find me" }))?;
        ensure(r.events.iter().any(|(_, d)| d.to_string().contains("find me")), "nobody sees it")
    });
}

/// A web server for a few requests. Returns what the last one contained.
struct Server { port: u16, seen: std::sync::Arc<std::sync::Mutex<String>> }

fn serve() -> Server {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let log = seen.clone();
    std::thread::spawn(move || for stream in listener.incoming() {
        let Ok(mut stream) = stream else { continue };
        let log = log.clone();
        std::thread::spawn(move || {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
            let (mut data, mut buf) = (Vec::new(), [0u8; 4096]);
            while let Ok(n) = stream.read(&mut buf) {
                if n == 0 { break }
                data.extend_from_slice(&buf[..n]);
                let text = String::from_utf8_lossy(&data);
                if let Some((head, body)) = text.split_once("\r\n\r\n") {
                    let length = head.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length:").and_then(|v| v.trim().parse::<usize>().ok())).unwrap_or(0);
                    if body.len() >= length { break }
                }
            }
            let request = String::from_utf8_lossy(&data).into_owned();
            let status = if request.contains("/missing") { "404 Not Found" } else { "200 OK" };
            if !request.is_empty() && !request.contains("favicon") { log.lock().unwrap().push_str(&request); }
            let (kind, body) = if request.contains("/page") { ("text/html", "<title>KF Page</title>hi") } else { ("application/json", "{\"text\":\"Grüße €\"}") };
            let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: {kind}; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        });
    });
    Server { port, seen }
}

fn web(lab: &mut Lab) {
    let server = serve();
    let base = format!("http://127.0.0.1:{}", server.port);
    lab.works("http_request", |l| {
        for (method, body) in [("GET", ""), ("POST", "{\"a\":\"ä€\"}"), ("PUT", "x"), ("DELETE", ""), ("PATCH", "x")] {
            server.seen.lock().unwrap().clear();
            let run = l.run(json!([act("http_request", json!({ "url": format!("{base}/api?x=1&y=2"), "method": method, "headers": "X-Test: it's ok\nContent-Type: application/json", "body": body, "variable": "r" }))]), json!({}), &["r"]);
            run.result.map_err(|e| format!("{method}: {e}"))?;
            let seen = server.seen.lock().unwrap().clone();
            ensure(seen.starts_with(&format!("{method} /api?x=1&y=2 ")) && seen.contains("X-Test: it's ok") && seen.contains("application/json"), format!("{method} sent {seen:?}"))?;
            ensure(seen.ends_with(&format!("\r\n\r\n{body}")), format!("{method}: body arrived as {:?}", seen.split("\r\n\r\n").nth(1)))?;
            ensure(run.vars[0].trim() == "{\"text\":\"Grüße €\"}", format!("{method}: answer is {:?}", run.vars[0]))?;
        }
        ensure(l.one("http_request", json!({ "url": format!("{base}/missing"), "method": "GET" })).is_err(), "404 is not an error")
    });
    let edge = || find(|t, c| c.starts_with("Chrome_WidgetWin") && t.contains("Edge"));
    if !std::path::Path::new(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe").exists() || edge().is_some() {
        for kind in ["open_url", "search_the_web", "get_url_from_browser"] { lab.skip(kind, "kein Browser, oder Edge ist schon offen"); }
    } else {
        lab.works("open_url", |l| {
            server.seen.lock().unwrap().clear();
            l.one("open_url", json!({ "url": format!("{base}/page?a=1&b=2") }))?;
            ensure(wait_for(25.0, || server.seen.lock().unwrap().starts_with("GET /page?a=1&b=2 ")), "the page was not loaded")
        });
        lab.works("get_url_from_browser", |l| {
            ensure(wait_for(10.0, || find(|t, _| t.contains("KF Page")).is_some()), "the browser does not show the page")?;
            unsafe { SetForegroundWindow(find(|t, _| t.contains("KF Page")).unwrap()) };
            vars(l, "get_url_from_browser", json!({ "variable": "u" }), json!({}), &[("u", &format!("{base}/page?a=1&b=2"))])
        });
        lab.works("search_the_web", |l| {
            for (engine, host) in [("google", "https://www.google.com/"), ("bing", "https://www.bing.com/"), ("duckduckgo", "https://duckduckgo.com/")] {
                l.one("search_the_web", json!({ "query": "hello world", "engine": engine }))?;
                let mut url = String::new();
                let arrived = wait_for(12.0, || { url = edge().and_then(|h| crate::windows::ui_automation::browser_url(h).ok()).unwrap_or_default(); url.starts_with(host) && url.contains("hello") });
                ensure(arrived, format!("{engine}: the browser shows {url:?}"))?;
            }
            Ok(())
        });
        // Only the windows that these checks have opened
        for _ in 0..3 { if let Some(h) = edge() { close(h); wait_for(3.0, || edge() != Some(h)); } }
    }
    for kind in ["new_browser_tab", "next_browser_tab", "prev_browser_tab", "select_browser_tab", "set_browser_url", "get_browser_field", "set_browser_field", "set_browser_checkbox", "submit_browser_form", "click_browser_link", "focus_browser_field", "wait_for_browser_load", "execute_js_in_browser"] {
        // Without a browser window each of them should fail
        lab.stub(kind, "Browser-Steuerung fehlt (B10), meldet trotzdem Erfolg", |l| ensure(l.one(kind, json!({ "url": format!("{base}/tab"), "fieldName": "x", "variable": "v", "script": "return 1", "timeout": 100 })).is_err(), "no error"));
    }
    for kind in ["telegram_send_message", "telegram_read_messages", "telegram_send_photo", "telegram_send_file", "telegram_get_updates", "telegram_reply_to_message"] {
        lab.skip(kind, "kein Bot-Token in der VM");
        let run = lab.one(kind, json!({ "chatId": "1", "text": "x", "messageId": "1", "photoPath": exe(), "filePath": exe() }));
        if run.is_ok() { lab.works(kind, |_| Err("no error without a token".into())); }
    }
}

fn volume() -> i32 { Command::new(exe()).arg("--volume").status().unwrap().code().unwrap_or(9999) }

fn system(lab: &mut Lab) {
    let before = volume();
    if before == 9999 {
        lab.skip("set_volume", "kein Audiogerät");
        lab.skip("toggle_mute", "kein Audiogerät");
    } else {
        lab.works("set_volume", |l| {
            for (params, want) in [(json!({ "action": "unmute" }), None), (json!({ "action": "set", "level": 37 }), Some(37)), (json!({ "action": "mute" }), Some(1037)), (json!({ "action": "unmute" }), Some(37))] {
                l.one("set_volume", params.clone())?;
                if let Some(want) = want { ensure(volume() == want, format!("{params}: {}", volume()))?; }
            }
            Ok(())
        });
        lab.works("toggle_mute", |l| { let old = volume(); l.one("toggle_mute", json!({}))?; same((volume() - old).abs(), 1000)?; l.one("toggle_mute", json!({}))?; same(volume(), old) });
        let _ = lab.one("set_volume", json!({ "action": "set", "level": before % 1000 }));
        let _ = lab.one("set_volume", json!({ "action": if before >= 1000 { "mute" } else { "unmute" } }));
    }
    lab.skip("set_brightness", "kein Monitor mit Helligkeitsregler");
    lab.stub("set_audio_device", "schaltet nichts um", |l| ensure(l.one("set_audio_device", json!({ "deviceName": "no such device" })).is_err(), "no error"));

    let light = |name: &str| String::from_utf8_lossy(&Command::new("reg").args(["query", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "/v", name]).creation_flags(0x0800_0000).output().unwrap().stdout).contains("0x1");
    let themes = || (light("AppsUseLightTheme"), light("SystemUsesLightTheme"));
    let old = themes();
    lab.works("set_dark_mode", |l| {
        l.one("set_dark_mode", json!({ "enabled": true }))?; same(themes(), (false, false))?;
        l.one("set_dark_mode", json!({ "enabled": false }))?; same(themes(), (true, true))
    });
    let _ = lab.one("set_dark_mode", json!({ "enabled": !old.0 }));
    if old.0 != old.1 { println!("  set_dark_mode: apps and system had different settings, now both follow the apps"); }

    let wallpaper = || { let mut buf = [0u16; 300]; unsafe { SystemParametersInfoW(SPI_GETDESKWALLPAPER, 300, buf.as_mut_ptr() as _, 0) }; String::from_utf16_lossy(&buf).trim_end_matches('\0').to_string() };
    let old = wallpaper();
    lab.works("set_desktop_image", |l| {
        l.one("capture_screen", json!({ "savePath": path("wall.bmp"), "region": { "x": 0, "y": 0, "width": 64, "height": 64 } }))?;
        l.one("set_desktop_image", json!({ "path": path("wall.bmp") }))?; same(wallpaper(), path("wall.bmp"))?;
        ensure(l.one("set_desktop_image", json!({ "path": path("no.bmp") })).is_err(), "no error for a missing file")
    });
    let _ = lab.one("set_desktop_image", json!({ "path": old }));

    let old = screen();
    let mode = |i: u32| unsafe { let mut m: winapi::um::wingdi::DEVMODEW = std::mem::zeroed(); m.dmSize = std::mem::size_of_val(&m) as u16; (EnumDisplaySettingsW(std::ptr::null(), i, &mut m) != 0).then_some((m.dmPelsWidth as i32, m.dmPelsHeight as i32)) };
    let other = (0..).map_while(mode).find(|m| *m != old && m.0 >= 800);
    if other.is_none() { lab.skip("set_screen_resolution", &format!("der Bildschirm kann nur {} × {}", old.0, old.1)); }
    if let Some(other) = other { lab.works("set_screen_resolution", |l| {
        l.one("set_screen_resolution", json!({ "width": other.0, "height": other.1 }))?;
        let changed = wait_for(5.0, || screen() == other);
        let back = l.one("set_screen_resolution", json!({ "width": old.0, "height": old.1 }));
        ensure(changed, format!("still {:?}", screen()))?; back?;
        ensure(wait_for(5.0, || screen() == old), format!("not back at {old:?}"))?;
        ensure(l.one("set_screen_resolution", json!({ "width": 123, "height": 45 })).is_err(), "no error for an impossible size")
    }); }

    lab.works("wake_screen", |l| {
        let last = || unsafe { let mut i = LASTINPUTINFO { cbSize: 8, dwTime: 0 }; GetLastInputInfo(&mut i); i.dwTime };
        let before = last(); std::thread::sleep(Duration::from_millis(100));
        l.one("wake_screen", json!({}))?; ensure(wait_for(1.0, || last() != before), "Windows saw no input")
    });
    lab.note("wake_screen", "Eingabe kommt an, der Bildschirm war nicht aus (sleep_screen ist gesperrt)");
    screen_saver(lab);

    for kind in ["system_sleep", "restart_computer", "shut_down_computer", "log_out", "sleep_screen", "quit_all_apps", "quit_other_apps"] { lab.skip(kind, "Sperrliste, nie ausgeführt"); }
}

fn screen_saver(lab: &mut Lab) {
    let key = r"HKCU\Control Panel\Desktop";
    let reg = |args: &[&str]| Command::new("reg").args(args).creation_flags(0x0800_0000).output().unwrap();
    let value = |name: &str| String::from_utf8_lossy(&reg(&["query", key, "/v", name]).stdout).lines().find(|l| l.contains(name)).and_then(|l| l.split("REG_SZ").nth(1)).map(|v| v.trim().to_string());
    if value("ScreenSaverIsSecure").as_deref() == Some("1") || value("SCRNSAVE.EXE").is_some() {
        return lab.skip("start_screen_saver", "ein eigener Bildschirmschoner ist eingestellt");
    }
    reg(&["add", key, "/v", "SCRNSAVE.EXE", "/d", r"C:\Windows\System32\scrnsave.scr", "/f"]);
    let active = |on: u32| unsafe { SystemParametersInfoW(SPI_SETSCREENSAVEACTIVE, on, std::ptr::null_mut(), 0) };
    let mut was = 0i32;
    unsafe { SystemParametersInfoW(SPI_GETSCREENSAVEACTIVE, 0, &mut was as *mut _ as _, 0) };
    active(1);
    let running = || { let mut on = 0i32; unsafe { SystemParametersInfoW(SPI_GETSCREENSAVERRUNNING, 0, &mut on as *mut _ as _, 0) }; on != 0 };
    lab.works("start_screen_saver", |l| {
        let run = l.run_for(json!([act("start_screen_saver", json!({}))]), json!({}), &[], 10.0);
        let started = wait_for(5.0, running);
        // It has a desktop of its own, our mouse does not reach it
        Command::new("taskkill").args(["/F", "/IM", "scrnsave.scr"]).creation_flags(0x0800_0000).output().unwrap();
        ensure(wait_for(5.0, || !running()), "it does not end")?;
        std::thread::sleep(Duration::from_millis(500));
        run.result?; ensure(started, "it did not start")
    });
    active(was as u32);
    reg(&["delete", key, "/v", "SCRNSAVE.EXE", "/f"]);
}
