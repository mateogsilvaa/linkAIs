// Ventana propia de LinkAIs. Arranca el motor (Node), lo enseña y lo cierra al salir.
#![windows_subsystem = "windows"]

use std::{
    env, fs,
    io::{Read, Write},
    net::{SocketAddr, TcpStream},
    os::windows::{io::AsRawHandle, process::CommandExt},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    ptr::{null, null_mut},
    thread,
    time::{Duration, Instant},
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::windows::IconExtWindows,
    window::{Icon, Theme, UserAttentionType, WindowBuilder},
};
use windows_sys::Win32::{
    Foundation::{GetLastError, ERROR_ALREADY_EXISTS, HANDLE},
    System::{JobObjects::*, Threading::CreateMutexW},
    UI::{Shell::ShellExecuteW, WindowsAndMessaging::*},
};
use wry::{NewWindowResponse, WebContext, WebViewBuilder};

const TITLE: &str = "LinkAIs";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

enum Msg {
    Ready,
    Failed(String),
    Page(String),
}

#[derive(PartialEq)]
enum Found {
    Nothing,
    Ours,
    Old,
    Foreign,
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn ask(text: &str, flags: MESSAGEBOX_STYLE) -> MESSAGEBOX_RESULT {
    unsafe { MessageBoxW(null_mut(), wide(text).as_ptr(), wide(TITLE).as_ptr(), flags | MB_SETFOREGROUND) }
}

/// Carpeta de la plataforma: la del programa o una por encima.
fn root() -> Option<PathBuf> {
    let exe = env::current_exe().ok()?;
    exe.ancestors().skip(1).find(|d| d.join("src/server.js").is_file()).map(Path::to_path_buf)
}

fn probe(port: u16) -> Found {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else { return Found::Nothing };
    let _ = s.set_read_timeout(Some(Duration::from_secs(3)));
    let mut out = String::new();
    let _ = write!(s, "GET /api/app HTTP/1.1\r\nHost: localhost:{port}\r\nConnection: close\r\n\r\n");
    let _ = s.read_to_string(&mut out);
    if out.contains("\"app\":\"LinkAIs\"") {
        Found::Ours
    } else if out.contains("No existe") {
        Found::Old
    } else {
        Found::Foreign
    }
}

/// Al pulsar un aviso llega «linkais://p/3»: el motor lleva la ventana a ese proyecto.
fn asked() -> Option<u32> {
    env::args().find_map(|a| a.strip_prefix("linkais://p/").and_then(|x| x.trim_end_matches('/').parse().ok()))
}
fn go(port: u16) {
    let Some(id) = asked() else { return };
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else { return };
    let _ = s.set_read_timeout(Some(Duration::from_secs(3)));
    let body = format!("{{\"project\":{id}}}");
    let _ = write!(s, "POST /api/open HTTP/1.1\r\nHost: localhost:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
    let _ = s.read_to_string(&mut String::new());
}

/// Todo lo que cuelga de este grupo termina con la ventana, aunque el programa falle.
fn job() -> HANDLE {
    unsafe {
        let job = CreateJobObjectW(null(), null());
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, std::mem::size_of_val(&info) as u32);
        job
    }
}

fn start_engine(root: &Path, home: &Path) -> Result<Child, String> {
    let log = fs::File::create(home.join("app.log")).map_err(|e| e.to_string())?;
    let err = log.try_clone().map_err(|e| e.to_string())?;
    // La descarga trae su propio Node; desde el código se usa el instalado.
    let own = root.join("runtime").join("node.exe");
    let child = Command::new(if own.is_file() { own } else { PathBuf::from("node") })
        .arg("src/server.js")
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(log)
        .stderr(err)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|_| "No encuentro Node en este ordenador. Instálalo desde nodejs.org (versión 24 o superior) y vuelve a abrir LinkAIs.".to_string())?;
    unsafe { AssignProcessToJobObject(job(), child.as_raw_handle() as HANDLE) };
    Ok(child)
}

fn open_outside(url: &str) {
    if url.starts_with("https://") || url.starts_with("http://") {
        unsafe { ShellExecuteW(null_mut(), wide("open").as_ptr(), wide(url).as_ptr(), null(), null(), SW_SHOWNORMAL) };
    }
}

fn splash(icon: &str) -> String {
    format!(
        "<!doctype html><meta charset=utf-8><style>html{{color-scheme:light dark;height:100%;background:light-dark(#f6f3f5,#101014)}}\
         body{{height:100%;margin:0;display:grid;place-items:center}}svg{{width:112px;animation:s 1.5s cubic-bezier(.4,0,.2,1) infinite alternate}}\
         @keyframes s{{to{{transform:rotate(180deg) scale(.9)}}}}@media(prefers-reduced-motion:reduce){{svg{{animation:none}}}}</style>{icon}"
    )
}

fn main() {
    let port: u16 = env::var("AIP_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(4317);
    // Una sola ventana: abrirlo otra vez trae la que ya hay.
    unsafe {
        CreateMutexW(null(), 1, wide("LinkAIs-ventana").as_ptr());
        if GetLastError() == ERROR_ALREADY_EXISTS {
            let w = FindWindowW(null(), wide(TITLE).as_ptr());
            if !w.is_null() {
                if IsIconic(w) != 0 {
                    ShowWindow(w, SW_RESTORE);
                }
                SetForegroundWindow(w);
            }
            go(port);
            return;
        }
    }
    let home = env::var_os("AIP_HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(env::var_os("USERPROFILE").unwrap_or_default()).join(".aiplatform"));
    let _ = fs::create_dir_all(&home);
    let Some(root) = root() else {
        ask("No encuentro la carpeta de LinkAIs. Si lo has descargado, extrae primero todo el ZIP. Deja LinkAIs.exe dentro de su carpeta y crea un acceso directo si lo quieres en otro sitio.", MB_ICONERROR);
        return;
    };

    let event_loop = EventLoopBuilder::<Msg>::with_user_event().build();
    let window = WindowBuilder::new()
        .with_title(TITLE)
        .with_inner_size(LogicalSize::new(1360.0, 880.0))
        .with_min_inner_size(LogicalSize::new(360.0, 560.0))
        .with_window_icon(Icon::from_resource(1, None).ok())
        .build(&event_loop)
        .expect("ventana");

    // Al encender el ordenador se abre sin ponerse delante.
    if env::args().any(|a| a == "--inicio") {
        window.set_minimized(true);
    }

    let base = format!("http://localhost:{port}");
    let (own, own2) = (format!("{base}/"), format!("{base}/"));
    let from_page = event_loop.create_proxy();
    let mut ctx = WebContext::new(Some(home.join("ventana")));
    let icon = fs::read_to_string(root.join("public/icon.svg")).unwrap_or_default();
    let webview = WebViewBuilder::new_with_web_context(&mut ctx)
        .with_html(splash(&icon))
        // Solo se navega por la plataforma; lo demás se abre en tu navegador.
        .with_navigation_handler(move |url| {
            let inside = url.starts_with(&own) || url.starts_with("about:") || url.starts_with("data:text/html");
            if !inside {
                open_outside(&url);
            }
            inside
        })
        .with_new_window_req_handler(|url, _| {
            open_outside(&url);
            NewWindowResponse::Deny
        })
        .with_ipc_handler(move |r| {
            if r.uri().to_string().starts_with(&own2) {
                let _ = from_page.send_event(Msg::Page(r.body().clone()));
            }
        })
        .build(&window);
    let webview = match webview {
        Ok(w) => w,
        Err(e) => {
            ask(&format!("No he podido abrir la ventana. Comprueba que Microsoft Edge WebView2 está instalado.\n\n{e}"), MB_ICONERROR);
            return;
        }
    };

    let to_loop = event_loop.create_proxy();
    let log = home.join("app.log");

    let mut mine = false;
    match probe(port) {
        Found::Ours => {
            let _ = to_loop.send_event(Msg::Ready);
        }
        Found::Old => {
            let _ = to_loop.send_event(Msg::Failed("Hay una versión anterior abierta. Cierra su ventana negra y vuelve a abrir LinkAIs.".into()));
        }
        Found::Foreign => {
            let _ = to_loop.send_event(Msg::Failed(format!("Otro programa está usando el puerto {port}. Ciérralo y vuelve a abrir LinkAIs.")));
        }
        Found::Nothing => match start_engine(&root, &home) {
            Err(e) => {
                let _ = to_loop.send_event(Msg::Failed(e));
            }
            Ok(mut child) => {
                mine = true;
                thread::spawn(move || {
                    let fail = |why: &str| {
                        let text = fs::read_to_string(&log).unwrap_or_default();
                        let tail: String = text.chars().rev().take(600).collect::<Vec<_>>().into_iter().rev().collect();
                        let _ = to_loop.send_event(Msg::Failed(format!("{why}\n\n{tail}")));
                    };
                    let start = Instant::now();
                    while probe(port) != Found::Ours {
                        if let Ok(Some(_)) = child.try_wait() {
                            return fail("El motor no ha podido arrancar.");
                        }
                        if start.elapsed() > Duration::from_secs(25) {
                            return fail("El motor tarda demasiado en arrancar.");
                        }
                        thread::sleep(Duration::from_millis(120));
                    }
                    let _ = to_loop.send_event(Msg::Ready);
                    let _ = child.wait();
                    fail("El motor se ha cerrado. Vuelve a abrir LinkAIs: lo que estaba en marcha queda en pausa.");
                });
            }
        },
    }

    let mut busy = false;
    let mut fixes = 0;
    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(Msg::Ready) => {
                // Abierto desde un aviso: directo a ese proyecto.
                let _ = webview.load_url(&asked().filter(|id| *id > 0).map_or(base.clone(), |id| format!("{base}/#{id}/chat")));
            }
            Event::UserEvent(Msg::Failed(why)) => {
                ask(&why, MB_ICONERROR);
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(Msg::Page(m)) => match m.as_str() {
                "theme:dark" => window.set_theme(Some(Theme::Dark)),
                "theme:light" => window.set_theme(Some(Theme::Light)),
                m if m.starts_with("width:") => {
                    // La página dice cuánto mide. Si no cuadra con la ventana, las letras salen enormes: se recoloca.
                    let seen: f64 = m[6..].parse().unwrap_or(0.0);
                    let real: f64 = window.inner_size().to_logical::<f64>(window.scale_factor()).width;
                    if seen > 0.0 && real > 0.0 && !window.is_minimized() && (real / seen > 1.3 || real / seen < 0.77) && fixes < 3 {
                        fixes += 1;
                        if let Ok(mut f) = fs::OpenOptions::new().append(true).create(true).open(home.join("ventana.log")) {
                            let _ = writeln!(f, "tamano descuadrado: pagina {seen}, ventana {real}, escala {}", window.scale_factor());
                        }
                        let _ = webview.zoom(1.0);
                        let size = window.inner_size();
                        let _ = webview.set_bounds(wry::Rect { position: tao::dpi::PhysicalPosition::new(0, 0).into(), size: tao::dpi::PhysicalSize::new(size.width, size.height.saturating_sub(1)).into() });
                        let _ = webview.set_bounds(wry::Rect { position: tao::dpi::PhysicalPosition::new(0, 0).into(), size: size.into() });
                        if fixes == 3 {
                            let _ = webview.load_url(&base);
                        }
                    }
                }
                "ping" if !window.is_focused() => window.request_user_attention(Some(UserAttentionType::Informational)),
                "busy:1" => busy = true,
                "busy:0" => busy = false,
                _ => {}
            },
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                let stay = busy && mine && ask("Las IAs están trabajando. Si cierras, el trabajo queda en pausa y podrás reanudarlo.\n\n¿Cerrar LinkAIs?", MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2) != IDYES;
                if !stay {
                    *flow = ControlFlow::Exit;
                }
            }
            _ => {}
        }
    });
}
