# HA Drawer

Control Home Assistant from your LG webOS TV without leaving what you're watching.

I wanted an easy, fast and convenient control panel I could configure inside of Home Assistant,
so I made it. It's a simple overlay app that let's you connect to your HA instance,
select a dashboard, and then control buttons and sliders using the remote (pointer, dpad and channel switch buttons).
The app works best if bound to a button on your remote (either via Quick Access, or LG Input Hook).

This is 100% AI written, and only tested on my TV running WebOS 26. It should
run on most TVs running at least WebOS 24. Feel free to use it. I may or may not keep this maintained.

<p>
  <img src="docs/screenshots/living-room.png" width="32%" alt="Living room lights, soundbar and climate controls">
  <img src="docs/screenshots/whole-home.png" width="32%" alt="Whole-home switches and scenes">
  <img src="docs/screenshots/sensors.png" width="32%" alt="Power, temperature and battery readings">
</p>

## Install

- **IPK** — Download the [latest IPK](https://github.com/vypxl/webos-ha-drawer/releases/latest) and install it with [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop).
- **Homebrew Channel** — Add this repository and install **HA Drawer**.

```text
https://raw.githubusercontent.com/vypxl/webos-ha-drawer/main/repo.json
```

Open HA Drawer and scan the QR code with a phone on the same network.

## Test on a TV

Enter `nix develop` or use direnv, then run `pnpm install` once. The shell provides
[ares-cli-rs](https://github.com/webosbrew/ares-cli-rs). Check that
`ares-setup-device --list` shows a device named `tv` before deploying.

```sh
app=io.vypxl.webos.hadrawer
version=$(node -p "require('./public/appinfo.json').version")
pnpm package &&
  ares-install -d tv "dist/ipk/${app}_${version}_all.ipk" &&
  ares-launch -d tv "$app"
```

The build uses LG's npm package for the TV SDK and packaging. For Web Inspector,
run `pnpm exec ares-inspect -d tv --app io.vypxl.webos.hadrawer --open`.
The Rust CLI stores devices in `~/.webos/ose` and LG's TV profile uses `~/.webos/tv`.
