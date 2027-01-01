//! Runs every action of KeyFlow for real and looks at what it did: the file,
//! the clipboard, the variable, the window or the key that arrived.
//!
//! Takes over the desktop for about a minute, so it only runs on request:
//! `cargo test -p keyflow-engine every_action -- --ignored --nocapture`
//!
//! The result is a table in `target/action-test.md`. Actions that are missing
//! or do only a part of their work are listed as stubs. The test fails once
//! such an action changes, so the list stays true.

mod cases;
mod lab;

use lab::Lab;

/// The actions the user can pick, from the page
const REGISTRY: &str = include_str!("../../../src/models/action.ts");

fn registry() -> Vec<&'static str> {
    REGISTRY.lines()
        .filter_map(|line| line.trim().strip_prefix("{ type: '")?.split_once('\''))
        .map(|(name, _)| name)
        .collect()
}

#[test]
#[ignore = "takes over the desktop"]
fn every_action() {
    assert!(crate::test_desktop::available(), "needs a desktop session");
    let mut lab = Lab::new();
    // KEYFLOW_ACTION_GROUPS=files,windows runs only some of them
    let wanted = std::env::var("KEYFLOW_ACTION_GROUPS").unwrap_or_default();
    for (name, group) in cases::GROUPS {
        if wanted.is_empty() || wanted.split(',').any(|w| w == name) {
            let start = std::time::Instant::now();
            group(&mut lab);
            println!("group {name}: {:?}", start.elapsed());
        }
    }

    let order = registry();
    let (table, problems) = lab.report(&order);
    println!("{table}");
    if wanted.is_empty() {
        let file = concat!(env!("CARGO_MANIFEST_DIR"), "/../target/action-test.md");
        std::fs::write(file, &table).unwrap();
        for action in &order {
            assert!(lab.rows.contains_key(*action), "{action} has no test");
        }
    }
    for action in lab.rows.keys() {
        assert!(order.contains(&action.as_str()), "{action} is not in the registry");
    }
    assert!(problems.is_empty(), "{} failed:\n{}", problems.len(), problems.join("\n"));
}
