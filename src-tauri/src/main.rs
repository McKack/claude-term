// debug builds too: the restart tool swaps them in over the installed app, and a console program opens a terminal window there
// (a click in that window stops the app at its next print)
#![windows_subsystem = "windows"]

fn main() {
    // #160 askpass mode: ssh runs this exe as SSH_ASKPASS → print the one-shot password, no app
    if let Ok(p) = std::env::var("CLAURACLE_ASKPASS") { println!("{p}"); return; }
    clauracle_lib::run()
}
