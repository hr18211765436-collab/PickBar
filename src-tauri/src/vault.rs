// Keep the DPAPI allocation and its LocalFree in the same scope.
#[cfg(windows)]
mod platform {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::{ffi::c_void, ptr};
    #[repr(C)]
    struct Blob {
        len: u32,
        data: *mut u8,
    }
    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            input: *const Blob,
            desc: *const u16,
            entropy: *const Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            out: *mut Blob,
        ) -> i32;
        fn CryptUnprotectData(
            input: *const Blob,
            desc: *mut *mut u16,
            entropy: *const Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            out: *mut Blob,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(p: *mut c_void) -> *mut c_void;
    }
    fn convert(bytes: &[u8], protect: bool) -> Result<Vec<u8>, String> {
        let input = Blob {
            len: bytes.len().try_into().map_err(|_| "密钥过长")?,
            data: bytes.as_ptr() as *mut u8,
        };
        let mut output = Blob {
            len: 0,
            data: ptr::null_mut(),
        };
        // CRYPTPROTECT_UI_FORBIDDEN, scoped to the current Windows user.
        unsafe {
            let ok = if protect {
                CryptProtectData(
                    &input,
                    ptr::null(),
                    ptr::null(),
                    ptr::null_mut(),
                    ptr::null_mut(),
                    1,
                    &mut output,
                )
            } else {
                CryptUnprotectData(
                    &input,
                    ptr::null_mut(),
                    ptr::null(),
                    ptr::null_mut(),
                    ptr::null_mut(),
                    1,
                    &mut output,
                )
            };
            if ok == 0 || output.data.is_null() {
                return Err("Windows 密钥保护失败，请确认当前用户或重新填写密钥".into());
            }
            let bytes = std::slice::from_raw_parts(output.data, output.len as usize).to_vec();
            LocalFree(output.data.cast());
            Ok(bytes)
        }
    }
    pub fn seal(s: &str) -> Result<String, String> {
        Ok(STANDARD.encode(convert(s.as_bytes(), true)?))
    }
    pub fn reveal(s: &str) -> Result<String, String> {
        let bytes = STANDARD.decode(s).map_err(|_| "密钥格式错误")?;
        String::from_utf8(convert(&bytes, false)?).map_err(|_| "无法读取密钥".into())
    }
}
#[cfg(windows)]
pub use platform::*;
#[cfg(not(windows))]
pub fn seal(s: &str) -> Result<String, String> {
    Ok(s.into())
}
#[cfg(not(windows))]
pub fn reveal(s: &str) -> Result<String, String> {
    Ok(s.into())
}
