//! Some tests need a desktop: Windows refuses hotkeys, keyboard layouts and
//! key presses in a session without one, such as SSH or a service.

use winapi::um::winuser::{GetProcessWindowStation, GetUserObjectInformationW, UOI_FLAGS, USEROBJECTFLAGS, WSF_VISIBLE};

/// False if the test has to be skipped. With `KEYFLOW_REQUIRE_DESKTOP` set it
/// fails instead, so that a run meant to be complete cannot skip anything.
pub fn available() -> bool {
    let visible = unsafe {
        let mut flags: USEROBJECTFLAGS = std::mem::zeroed();
        let size = std::mem::size_of::<USEROBJECTFLAGS>() as u32;
        GetUserObjectInformationW(
            GetProcessWindowStation() as _, UOI_FLAGS as i32, &mut flags as *mut _ as _, size, std::ptr::null_mut(),
        ) != 0 && flags.dwFlags & WSF_VISIBLE != 0
    };
    if !visible {
        assert!(std::env::var_os("KEYFLOW_REQUIRE_DESKTOP").is_none(), "no desktop in this session");
        eprintln!("SKIPPED: needs a desktop session");
    }
    visible
}
