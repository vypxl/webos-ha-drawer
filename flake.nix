{
  description = "HA Drawer for LG webOS TVs";

  inputs.flake-parts.url = "github:hercules-ci/flake-parts";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    inputs@{ flake-parts, ... }:
    flake-parts.lib.mkFlake { inherit inputs; } {
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      perSystem =
        { pkgs, lib, ... }:
        let
          manifest = lib.importJSON ./package.json;
          pnpm = pkgs.pnpm_12;
          tools = with pkgs; [
            nodejs_24
            pnpm
            git
            binutils
            gnutar
            gzip
            diffutils
          ];

          ares-cli-rs = pkgs.stdenvNoCC.mkDerivation (finalAttrs: {
            pname = "ares-cli-rs";
            version = "0.7.3";
            src =
              let
                inherit (finalAttrs) version;
                inherit (pkgs.stdenv.hostPlatform) system;
                release =
                  platform: hash:
                  pkgs.fetchurl {
                    url = "https://github.com/webosbrew/ares-cli-rs/releases/download/v${version}/ares-cli-rs-v${version}-${platform}.tar.gz";
                    inherit hash;
                  };
                releases = {
                  x86_64-linux = release "linux-x86_64" "sha256-TMWabUo6GDXq6n1/eJsN474+t+f4/rAUNrxqQ0Egya4=";
                  aarch64-linux = release "linux-aarch64" "sha256-19ol2p/X+jFQWGGNXLVWHg24MQI2Imbx27L4vtDJuRo=";
                  aarch64-darwin = release "macos-aarch64" "sha256-wbb50nUUMWROJEwlKYBQaI53tQcQMaMvrEroThQh4K4=";
                };
              in
              releases.${system};
            nativeBuildInputs = lib.optionals pkgs.stdenv.hostPlatform.isLinux [ pkgs.autoPatchelfHook ];
            buildInputs = lib.optionals pkgs.stdenv.hostPlatform.isLinux (
              with pkgs;
              [
                stdenv.cc.cc.lib
                openssl
                zlib
                glib
                gtk4
              ]
            );
            installPhase = ''
              install -Dm755 -t "$out/bin" ares-*
            '';
          });

          ipk = pkgs.stdenvNoCC.mkDerivation (finalAttrs: {
            pname = manifest.name;
            inherit (manifest) version;
            src = ./.;
            nativeBuildInputs = tools ++ [ pkgs.pnpmConfigHook ];
            pnpmDeps = pkgs.fetchPnpmDeps {
              inherit (finalAttrs) pname src;
              inherit pnpm;
              fetcherVersion = 5;
              hash = "sha256-onW9377Z+lynPdxrsGj4g4+PTfk0/ynD5id9AfmIk5k=";
            };
            buildPhase = "pnpm package";
            installPhase = ''install -Dm644 -t "$out" dist/ipk/*.ipk'';
          });
        in
        {
          devShells.default = pkgs.mkShellNoCC {
            packages = tools ++ [
              ares-cli-rs
              pkgs.lefthook
            ];
            shellHook = ''
              if [ -e .git ] && [ -f lefthook.yml ] && [ ! -x "$(git rev-parse --git-path hooks/pre-commit)" ]; then
                lefthook install pre-commit
              fi
            '';
          };
          packages.default = ipk;

          checks.default = ipk.overrideAttrs {
            doCheck = true;
            checkPhase = ''
              pnpm check
              for file in service/*.js service/*.mjs dist/service/index.js; do
                node --check "$file"
              done
              node scripts/check-bundle.mjs

              id=$(node -p "require('./dist/app/appinfo.json').id")
              version=$(node -p "require('./dist/app/appinfo.json').version")
              unpacked=$(mktemp -d)
              ar p "dist/ipk/''${id}_''${version}_all.ipk" data.tar.gz | tar -xz -C "$unpacked"
              diff -qr dist/app "$unpacked/usr/palm/applications/$id"
              diff -qr dist/service "$unpacked/usr/palm/services/$id.service"
            '';
          };
        };
    };
}
