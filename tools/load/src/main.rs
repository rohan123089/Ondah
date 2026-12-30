use seelen_core::resource::{Theme,Widget,SluResource};
use std::path::Path;
#[tokio::main]
async fn main(){let a:Vec<String>=std::env::args().collect();let out=&a[1];let mut w=vec![];let mut t=vec![];
for p in &a[2..]{let p=Path::new(p);
 if p.to_string_lossy().contains("widget"){match Widget::load(p).await{Ok(x)=>{println!("widget ok {} shortcuts {:?}",p.display(),x.shortcuts);w.push(x)},Err(e)=>println!("FAIL {} {e:?}",p.display())}}
 else{match Theme::load(p).await{Ok(x)=>{println!("theme ok {} parts {}",p.display(),x.styles.len());t.push(x)},Err(e)=>println!("FAIL {} {e:?}",p.display())}}}
std::fs::write(format!("{out}/widgets.json"),serde_json::to_string(&w).unwrap()).unwrap();std::fs::write(format!("{out}/themes.json"),serde_json::to_string(&t).unwrap()).unwrap();}
