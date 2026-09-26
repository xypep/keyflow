use crate::input::keyboard;

/// VK_MEDIA_NEXT_TRACK
const VK_MEDIA_NEXT_TRACK: u16 = 0xB0;
/// VK_MEDIA_PREV_TRACK
const VK_MEDIA_PREV_TRACK: u16 = 0xB1;
/// VK_MEDIA_STOP
const VK_MEDIA_STOP: u16 = 0xB2;
/// VK_MEDIA_PLAY_PAUSE
const VK_MEDIA_PLAY_PAUSE: u16 = 0xB3;

/// Toggle media play/pause
pub fn media_play_pause() -> Result<(), String> {
    eprintln!("[Media] Play/Pause");
    keyboard::send_keystroke(VK_MEDIA_PLAY_PAUSE, &[])
}

/// Skip to next track
pub fn media_next_track() -> Result<(), String> {
    eprintln!("[Media] Next Track");
    keyboard::send_keystroke(VK_MEDIA_NEXT_TRACK, &[])
}

/// Go to previous track
pub fn media_prev_track() -> Result<(), String> {
    eprintln!("[Media] Previous Track");
    keyboard::send_keystroke(VK_MEDIA_PREV_TRACK, &[])
}

/// Stop media playback
pub fn media_stop() -> Result<(), String> {
    eprintln!("[Media] Stop");
    keyboard::send_keystroke(VK_MEDIA_STOP, &[])
}
