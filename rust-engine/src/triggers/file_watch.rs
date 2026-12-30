use super::bindings::{impl_binding, SharedBindings};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

/// File watch trigger binding
#[derive(Debug, Clone)]
pub struct FileWatchBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub path: String,               // File or folder path
    pub watch_type: FileWatchType,
}

#[derive(Debug, Clone, PartialEq)]
pub enum FileWatchType {
    Created,
    Modified,
    Deleted,
    Any,
}

impl FileWatchType {
    pub fn from_str(s: &str) -> Self {
        match s.to_lowercase().as_str() {
            "created" => FileWatchType::Created,
            "modified" => FileWatchType::Modified,
            "deleted" => FileWatchType::Deleted,
            _ => FileWatchType::Any,
        }
    }
}

/// Event sent when a file change is detected
#[derive(Debug, Clone)]
pub struct FileWatchEvent {
    pub macro_id: String,
    pub trigger_id: String,
    pub change_type: String,
    pub file_path: String,
}

impl_binding!(FileWatchBinding);

pub struct FileWatchListener {
    bindings: SharedBindings<FileWatchBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl FileWatchListener {
    pub fn new() -> Self {
        Self {
            bindings: SharedBindings::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn bindings(&self) -> &SharedBindings<FileWatchBinding> {
        &self.bindings
    }

    pub fn start(&mut self, event_sender: Sender<FileWatchEvent>) {
        self.start_with(event_sender, Duration::from_secs(1));
    }

    fn start_with(&mut self, event_sender: Sender<FileWatchEvent>, interval: Duration) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }

        let bindings = self.bindings.clone();
        let running = self.running.clone();
        self.thread_handle = Some(thread::spawn(move || {
            file_watch_loop(bindings, event_sender, running, interval);
        }));
        eprintln!("[Triggers] File watch listener started");
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] File watch listener stopped");
    }
}

/// Simple polling-based file watcher
fn file_watch_loop(
    bindings: SharedBindings<FileWatchBinding>,
    event_sender: Sender<FileWatchEvent>,
    running: Arc<AtomicBool>,
    interval: Duration,
) {
    // Known files and their modification times per binding
    let mut known: HashMap<u64, Snapshot> = HashMap::new();

    while running.load(Ordering::SeqCst) {
        let entries = bindings.snapshot();
        known.retain(|key, _| entries.iter().any(|e| e.key == *key));

        for entry in entries {
            let binding = entry.binding;
            let new_state = scan_path(&binding.path);
            // Files that exist when the trigger is added are not new
            let Some(old_state) = known.insert(entry.key, new_state.clone()) else { continue };

            for (change, path) in changes(&old_state, &new_state) {
                if binding.watch_type != FileWatchType::Any && binding.watch_type != change {
                    continue;
                }
                let change_type = match change {
                    FileWatchType::Created => "created",
                    FileWatchType::Deleted => "deleted",
                    _ => "modified",
                };
                eprintln!("[Triggers] File {}: {:?}", change_type, path);
                let _ = event_sender.send(FileWatchEvent {
                    macro_id: binding.macro_id.clone(),
                    trigger_id: binding.trigger_id.clone(),
                    change_type: change_type.to_string(),
                    file_path: path.to_string_lossy().to_string(),
                });
            }
        }

        thread::sleep(interval);
    }
}

type Snapshot = HashMap<PathBuf, Option<SystemTime>>;

fn changes<'a>(old: &'a Snapshot, new: &'a Snapshot) -> Vec<(FileWatchType, &'a PathBuf)> {
    let mut result = Vec::new();
    for (path, time) in new {
        match old.get(path) {
            None => result.push((FileWatchType::Created, path)),
            Some(old_time) if old_time != time => result.push((FileWatchType::Modified, path)),
            Some(_) => {}
        }
    }
    result.extend(old.keys().filter(|p| !new.contains_key(*p)).map(|p| (FileWatchType::Deleted, p)));
    result
}

fn scan_path(path: &str) -> Snapshot {
    let mut result = HashMap::new();
    let p = PathBuf::from(path);

    if p.is_file() {
        let mtime = std::fs::metadata(&p).ok().and_then(|m| m.modified().ok());
        result.insert(p, mtime);
    } else if p.is_dir() {
        if let Ok(entries) = std::fs::read_dir(&p) {
            for entry in entries.flatten() {
                let entry_path = entry.path();
                let mtime = entry.metadata().ok().and_then(|m| m.modified().ok());
                result.insert(entry_path, mtime);
            }
        }
    }

    result
}

impl Drop for FileWatchListener {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::mpsc;

    #[test]
    fn binding_added_after_start_fires_until_removed() {
        let dir = std::env::temp_dir().join(format!("kf-watch-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("old.txt"), "x").unwrap();

        let (tx, rx) = mpsc::channel();
        let mut listener = FileWatchListener::new();
        listener.start_with(tx, Duration::from_millis(10));
        listener.bindings().add(FileWatchBinding {
            macro_id: "m".into(),
            trigger_id: "t".into(),
            path: dir.to_string_lossy().into_owned(),
            watch_type: FileWatchType::Any,
        });
        // The existing file does not count as created
        assert!(rx.recv_timeout(Duration::from_millis(300)).is_err());

        let wait = Duration::from_secs(10);
        let file = dir.join("new.txt");
        fs::write(&file, "").unwrap();
        let event = rx.recv_timeout(wait).unwrap();
        assert_eq!((event.change_type.as_str(), event.file_path), ("created", file.to_string_lossy().into_owned()));
        fs::remove_file(&file).unwrap();
        while rx.recv_timeout(wait).unwrap().change_type != "deleted" {}

        listener.bindings().remove("m", Some("t"));
        thread::sleep(Duration::from_millis(100));
        fs::write(&file, "").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(300)).is_err());
        listener.stop();
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn change_kinds() {
        let time = |s| Some(SystemTime::UNIX_EPOCH + Duration::from_secs(s));
        let old = HashMap::from([(PathBuf::from("a"), time(1)), (PathBuf::from("b"), time(1))]);
        let new = HashMap::from([(PathBuf::from("a"), time(2)), (PathBuf::from("c"), time(1))]);
        let mut found: Vec<_> = changes(&old, &new).into_iter()
            .map(|(kind, path)| format!("{:?} {}", kind, path.display())).collect();
        found.sort();
        assert_eq!(found, ["Created c", "Deleted b", "Modified a"]);
    }
}
