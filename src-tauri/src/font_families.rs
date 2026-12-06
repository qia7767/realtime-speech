use std::sync::OnceLock;
pub fn installed()->Vec<String>{static FONTS:OnceLock<Vec<String>>=OnceLock::new();FONTS.get_or_init(enumerate).clone()}
#[cfg(windows)]
fn enumerate()->Vec<String>{
 use std::collections::BTreeSet;
 use windows_sys::Win32::Graphics::Gdi::{EnumFontFamiliesExW,GetDC,ReleaseDC,DEFAULT_CHARSET,LOGFONTW,TEXTMETRICW};
 unsafe extern "system" fn collect(font:*const LOGFONTW,_:*const TEXTMETRICW,_:u32,data:isize)->i32{
  let family=unsafe{&(*font).lfFaceName};let end=family.iter().position(|c|*c==0).unwrap_or(family.len());let name=String::from_utf16_lossy(&family[..end]);if !name.is_empty()&&!name.starts_with('@')&&!name.chars().any(char::is_control){unsafe{&mut *(data as *mut BTreeSet<String>)}.insert(name);}1
 }
 let mut families=BTreeSet::new();unsafe{let dc=GetDC(std::ptr::null_mut());if !dc.is_null(){let mut query:LOGFONTW=std::mem::zeroed();query.lfCharSet=DEFAULT_CHARSET;EnumFontFamiliesExW(dc,&query,Some(collect),&mut families as *mut BTreeSet<String> as isize,0);ReleaseDC(std::ptr::null_mut(),dc);}}
 families.into_iter().collect()
}
#[cfg(not(windows))]
fn enumerate()->Vec<String>{
 use crate::platform::BackgroundCommand;
 let output=std::process::Command::new("fc-list").args(["--format","%{family}\n"]).background().output();let mut names=std::collections::BTreeSet::new();if let Ok(value)=output{if value.status.success(){for line in String::from_utf8_lossy(&value.stdout).lines(){for name in line.split(','){let name=name.trim();if !name.is_empty()&&!name.chars().any(char::is_control){names.insert(name.to_owned());}}}}}if names.is_empty(){names.extend(["sans-serif","serif","monospace"].map(str::to_owned));}names.into_iter().collect()
}
