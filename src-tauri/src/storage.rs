//! Macros, settings and history as JSON files in `%APPDATA%\KeyFlow`.

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const SCHEMA_VERSION: u64 = 1;
/// Loaded at the start. Snapshots are read when they are needed.
const DOCUMENTS: [&str; 4] = ["macros", "settings", "history", "favorites"];

#[derive(Serialize, Default, Debug)]
pub struct Loaded {
    pub documents: Map<String, Value>,
    /// Problems the user has to know about
    pub errors: Vec<String>,
}

pub struct Storage {
    dir: PathBuf,
    /// Files that could not be read and must not be overwritten
    protected: Mutex<HashSet<String>>,
    /// One writer at a time
    writing: Mutex<()>,
}

impl Storage {
    pub fn new(dir: PathBuf) -> Self {
        Storage { dir, protected: Mutex::default(), writing: Mutex::default() }
    }

    pub fn exists(&self, name: &str) -> bool {
        self.path(name).is_ok_and(|p| p.exists())
    }

    pub fn load(&self) -> Loaded {
        let mut loaded = Loaded::default();
        for name in DOCUMENTS {
            match self.read(name) {
                Ok(Some(data)) => { loaded.documents.insert(name.to_string(), data); }
                Ok(None) => {}
                Err(e) => loaded.errors.push(e),
            }
        }
        loaded
    }

    /// None if there is no such document yet.
    pub fn read(&self, name: &str) -> Result<Option<Value>, String> {
        let path = self.path(name)?;
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            Err(e) if e.kind() == ErrorKind::InvalidData => return self.set_aside(&path),
            Err(e) => {
                self.protected.lock().unwrap().insert(name.to_string());
                return Err(format!("{} cannot be read, changes are not saved: {}", path.display(), e));
            }
        };
        let Ok(Value::Object(mut file)) = serde_json::from_str(&text) else {
            return self.set_aside(&path);
        };
        let version = file.get("schemaVersion").and_then(Value::as_u64);
        match (version, file.remove("data")) {
            (Some(SCHEMA_VERSION), Some(data)) => Ok(Some(data)),
            (Some(version), _) if version > SCHEMA_VERSION => {
                self.protected.lock().unwrap().insert(name.to_string());
                Err(format!("{} was saved by a newer version of KeyFlow, changes are not saved", path.display()))
            }
            _ => self.set_aside(&path),
        }
    }

    /// Keep a damaged file under another name instead of overwriting it.
    fn set_aside(&self, path: &Path) -> Result<Option<Value>, String> {
        let copy = (1..).map(|n| path.with_extension(format!("damaged-{n}.json"))).find(|p| !p.exists()).unwrap();
        match fs::rename(path, &copy) {
            Ok(()) => Err(format!("{} is damaged and was kept as {}", path.display(), copy.display())),
            Err(e) => Err(format!("{} is damaged and cannot be renamed: {}", path.display(), e)),
        }
    }

    /// The old file stays complete until the new one is, also in a power cut.
    pub fn write(&self, name: &str, data: &Value) -> Result<(), String> {
        let path = self.path(name)?;
        if self.protected.lock().unwrap().contains(name) {
            return Err(format!("{} is protected because it could not be read", path.display()));
        }
        let _one = self.writing.lock().unwrap();
        let temp = path.with_extension("tmp");
        let save = || -> std::io::Result<()> {
            fs::create_dir_all(path.parent().unwrap())?;
            let mut file = File::create(&temp)?;
            serde_json::to_writer(&mut file, &json!({ "schemaVersion": SCHEMA_VERSION, "data": data }))?;
            file.flush()?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temp, &path)
        };
        save().map_err(|e| format!("{} cannot be saved: {}", path.display(), e))
    }

    fn path(&self, name: &str) -> Result<PathBuf, String> {
        if DOCUMENTS.contains(&name) {
            return Ok(self.dir.join(format!("{name}.json")));
        }
        match name.strip_prefix("snapshots/") {
            Some(id) if !id.is_empty() && id.len() <= 100 => Ok(self.dir.join("snapshots").join(format!("{}.json", file_name(id)))),
            _ => Err(format!("Unknown document: {name}")),
        }
    }
}

/// Imported macros can have any id. The prefix avoids names like `con`.
fn file_name(id: &str) -> String {
    let mut name = "m_".to_string();
    for byte in id.bytes() {
        match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'_' | b'-' => name.push(byte as char),
            _ => name.push_str(&format!("%{byte:02X}")),
        }
    }
    name
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub struct TempDir(pub PathBuf);

    impl TempDir {
        pub fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("kf-{}-{}", name, std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn documents_come_back_after_a_restart() {
        let dir = TempDir::new("roundtrip");
        let storage = Storage::new(dir.0.join("new"));
        assert!(storage.load().documents.is_empty());
        let macros = json!({ "macros": [{ "name": "Änne € 😀" }], "groups": [] });
        storage.write("macros", &json!({})).unwrap();
        storage.write("macros", &macros).unwrap();
        storage.write("snapshots/a b/../c", &json!([1])).unwrap();

        let storage = Storage::new(dir.0.join("new"));
        let loaded = storage.load();
        assert!(loaded.errors.is_empty());
        assert_eq!(loaded.documents["macros"], macros);
        assert_eq!(storage.read("snapshots/a b/../c").unwrap(), Some(json!([1])));
        assert!(dir.0.join("new/snapshots/m_a%20b%2F%2E%2E%2Fc.json").exists());
        let file: Value = serde_json::from_str(&fs::read_to_string(dir.0.join("new/macros.json")).unwrap()).unwrap();
        assert_eq!(file["schemaVersion"], 1);
    }

    #[test]
    fn damaged_files_are_kept_and_reported() {
        let dir = TempDir::new("damaged");
        let storage = Storage::new(dir.0.clone());
        for (n, content) in [&b"{\"schemaVersion\":1,\"da"[..], &[0xff, 0xfe, 0x00][..], &b"[]"[..]].iter().enumerate() {
            fs::write(dir.0.join("macros.json"), content).unwrap();
            let loaded = storage.load();
            assert!(loaded.errors[0].contains("damaged"), "{loaded:?}");
            assert_eq!(fs::read(dir.0.join(format!("macros.damaged-{}.json", n + 1))).unwrap(), *content);
        }
        storage.write("macros", &json!([])).unwrap();
    }

    #[test]
    fn files_of_a_newer_version_are_not_overwritten() {
        let dir = TempDir::new("newer");
        let content = r#"{"schemaVersion":2,"data":{"x":1}}"#;
        fs::write(dir.0.join("macros.json"), content).unwrap();
        let storage = Storage::new(dir.0.clone());
        assert!(storage.load().errors[0].contains("newer version"));
        assert!(storage.write("macros", &json!([])).is_err());
        assert_eq!(fs::read_to_string(dir.0.join("macros.json")).unwrap(), content);
    }

    #[test]
    fn errors_reach_the_caller() {
        let dir = TempDir::new("errors");
        fs::write(dir.0.join("file"), "").unwrap();
        // The folder cannot be created because a file has its name
        assert!(Storage::new(dir.0.join("file")).write("macros", &json!([])).unwrap_err().contains("cannot be saved"));
        for name in ["../macros", "snapshots/", "other", ""] {
            assert!(Storage::new(dir.0.clone()).write(name, &json!([])).is_err(), "{name}");
        }
    }
}
