//! Takes over the data of the Electron version, which kept everything in the
//! `localStorage` of its browser (a LevelDB folder). The old data stays as it is.

use crate::storage::Storage;
use rusty_leveldb::{LdbIterator, Options, DB};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

/// Import once, as long as there are no macros in the new place. Returns
/// whether something was imported.
pub fn import(electron_dir: &Path, storage: &Storage) -> Result<bool, String> {
    let source = electron_dir.join("Local Storage").join("leveldb");
    if storage.exists("macros") || !source.is_dir() {
        return Ok(false);
    }
    let fail = |e: String| format!("The data of the previous version could not be imported from {}: {}", source.display(), e);
    let Some(entries) = read_local_storage(&source).map_err(&fail)? else {
        return Ok(false);
    };
    let parse = |key: &str| entries.get(key).and_then(|text| serde_json::from_str::<Value>(text).ok());

    for (key, text) in &entries {
        if let (Some(id), Ok(snapshots)) = (key.strip_prefix("keyflow_snapshots_"), serde_json::from_str(text)) {
            // Macros matter more than their old versions
            if let Err(e) = storage.write(&format!("snapshots/{id}"), &snapshots) {
                eprintln!("[Import] {e}");
            }
        }
    }
    for (key, name) in [
        ("keyflow_settings", "settings"),
        ("keyflow_analytics", "history"),
        ("keyflow_favorite_actions", "favorites"),
    ] {
        if let Some(data) = parse(key) {
            storage.write(name, &data).map_err(&fail)?;
        }
    }
    // Last, because this file ends the import
    let macros = parse("keyflow_macros").ok_or_else(|| fail("the macros are not readable".into()))?;
    let groups = parse("keyflow_groups").unwrap_or_else(|| json!([]));
    storage.write("macros", &json!({ "macros": macros, "groups": groups })).map_err(&fail)?;
    Ok(true)
}

/// The entries of the origin with the most macro data. A developer's folder
/// has one origin per port of the development server.
fn read_local_storage(source: &Path) -> Result<Option<HashMap<String, String>>, String> {
    // Work on a copy: opening a database changes it
    let copy = std::env::temp_dir().join(format!("keyflow-import-{}", std::process::id()));
    let _ = fs::remove_dir_all(&copy);
    let result = copy_files(source, &copy).and_then(|_| read_database(&copy));
    let _ = fs::remove_dir_all(&copy);

    let macros_size = |entries: &HashMap<String, String>| entries.get("keyflow_macros").map_or(0, String::len);
    Ok(result?.into_values().filter(|e| macros_size(e) > 0).max_by_key(macros_size))
}

fn copy_files(from: &Path, to: &Path) -> Result<(), String> {
    let copy = || -> std::io::Result<()> {
        fs::create_dir_all(to)?;
        for entry in fs::read_dir(from)? {
            let entry = entry?;
            if entry.file_type()?.is_file() && entry.file_name() != "LOCK" {
                fs::copy(entry.path(), to.join(entry.file_name()))?;
            }
        }
        Ok(())
    };
    copy().map_err(|e| e.to_string())
}

/// All entries by origin. Keys are `_<origin>\0<text>`; a text starts with a
/// byte for its encoding.
fn read_database(dir: &Path) -> Result<HashMap<Vec<u8>, HashMap<String, String>>, String> {
    let options = Options { create_if_missing: false, ..Options::default() };
    let mut db = DB::open(dir, options).map_err(|e| e.to_string())?;
    let mut iter = db.new_iter().map_err(|e| e.to_string())?;
    let mut origins: HashMap<Vec<u8>, HashMap<String, String>> = HashMap::new();
    while let Some((key, value)) = iter.next() {
        let Some(key) = key.strip_prefix(b"_") else { continue };
        let Some(end) = key.iter().position(|b| *b == 0) else { continue };
        if let (Some(name), Some(text)) = (decode(&key[end + 1..]), decode(&value)) {
            origins.entry(key[..end].to_vec()).or_default().insert(name, text);
        }
    }
    Ok(origins)
}

fn decode(bytes: &[u8]) -> Option<String> {
    match bytes.split_first()? {
        (0, utf16) => {
            let units: Vec<u16> = utf16.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
            String::from_utf16(&units).ok()
        }
        (1, latin1) => Some(latin1.iter().map(|b| *b as char).collect()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::tests::TempDir;

    fn utf16(text: &str) -> Vec<u8> {
        std::iter::once(0).chain(text.encode_utf16().flat_map(u16::to_le_bytes)).collect()
    }

    fn latin1(text: &str) -> Vec<u8> {
        std::iter::once(1).chain(text.chars().map(|c| c as u8)).collect()
    }

    fn electron_profile(dir: &Path, entries: &[(&str, &str, Vec<u8>)]) {
        let path = dir.join("Local Storage/leveldb");
        fs::create_dir_all(&path).unwrap();
        let mut db = DB::open(&path, Options::default()).unwrap();
        db.put(b"VERSION", b"1").unwrap();
        for (origin, key, value) in entries {
            let key = [b"_", origin.as_bytes(), b"\0", &latin1(key)].concat();
            db.put(&key, value).unwrap();
        }
        db.close().unwrap();
    }

    #[test]
    fn everything_is_imported_once() {
        let dir = TempDir::new("legacy");
        electron_profile(&dir.0, &[
            ("http://localhost:5173", "keyflow_macros", latin1("[]")),
            ("file://", "keyflow_macros", utf16(r#"[{"id":"m1","name":"Grüße € 😀"}]"#)),
            ("file://", "keyflow_groups", latin1(r#"[{"id":"default","name":"Büro"}]"#)),
            ("file://", "keyflow_settings", latin1(r#"{"autoLaunch":true}"#)),
            ("file://", "keyflow_snapshots_m1", latin1(r#"[{"id":"s"}]"#)),
        ]);
        let storage = Storage::new(dir.0.clone());
        assert!(import(&dir.0, &storage).unwrap());
        let documents = storage.load().documents;
        assert_eq!(documents["macros"], json!({
            "macros": [{ "id": "m1", "name": "Grüße € 😀" }],
            "groups": [{ "id": "default", "name": "Büro" }],
        }));
        assert_eq!(documents["settings"], json!({ "autoLaunch": true }));
        assert_eq!(storage.read("snapshots/m1").unwrap(), Some(json!([{ "id": "s" }])));

        storage.write("macros", &json!("changed")).unwrap();
        assert!(!import(&dir.0, &storage).unwrap());
        assert_eq!(storage.load().documents["macros"], "changed");
    }

    #[test]
    fn nothing_to_import_is_no_error() {
        let dir = TempDir::new("legacy-none");
        let storage = Storage::new(dir.0.join("new"));
        assert!(!import(&dir.0, &storage).unwrap());
        electron_profile(&dir.0, &[("file://", "other", latin1("1"))]);
        assert!(!import(&dir.0, &storage).unwrap());
    }

    #[test]
    fn unreadable_data_is_reported_and_kept() {
        let dir = TempDir::new("legacy-bad");
        let path = dir.0.join("Local Storage/leveldb");
        fs::create_dir_all(&path).unwrap();
        fs::write(path.join("CURRENT"), "MANIFEST-000099\n").unwrap();
        let storage = Storage::new(dir.0.join("new"));
        assert!(import(&dir.0, &storage).unwrap_err().contains("could not be imported"));
        assert!(path.join("CURRENT").exists() && !storage.exists("macros"));
    }
}
