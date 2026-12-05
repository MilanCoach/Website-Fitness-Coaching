#!/bin/zsh
set -euo pipefail
if [[ "$(uname -s)" != "Darwin" ]]; then print 'Run this installer on your Mac.'; exit 1; fi
sync_node_path="$(command -v node || true)"
if [[ -z "$sync_node_path" ]]; then print 'Install Node.js 22 or later from https://nodejs.org, then run this installer again.'; exit 1; fi
"$sync_node_path" -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)' || { print 'Node.js 22 or later is required.'; exit 1; }
print 'Choose or create the folder for completed client documents.'
sync_destination="$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "Choose or create your Coaching Clients folder")')"
read 'sync_site_origin?Full workers.dev website URL: '
read -rs 'sync_secret?Paste ONBOARDING_SYNC_TOKEN (hidden): '; print
if (( ${#sync_secret} < 24 )); then print 'Use the same sync token configured in Cloudflare, at least 24 characters.'; exit 1; fi
sync_app_path="$HOME/Library/Application Support/MilanCoaching"
mkdir -p "$sync_app_path" "$HOME/Library/LaunchAgents"
chmod 700 "$sync_app_path"
cp "${0:A:h}/mac-sync.mjs" "$sync_app_path/mac-sync.mjs"
/usr/bin/security add-generic-password -U -a "$(id -un)" -s 'com.milangrubor.coaching-sync' -w "$sync_secret"
unset sync_secret
SYNC_APP_PATH="$sync_app_path" SYNC_DESTINATION="$sync_destination" SYNC_ORIGIN="$sync_site_origin" SYNC_NODE_PATH="$sync_node_path" "$sync_node_path" --input-type=module <<'JS'
import { writeFileSync } from 'node:fs';
import os from 'node:os';
const app=process.env.SYNC_APP_PATH,node=process.env.SYNC_NODE_PATH;
const xml=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
writeFileSync(app+'/sync.json',JSON.stringify({origin:process.env.SYNC_ORIGIN,destination:process.env.SYNC_DESTINATION},null,2),{mode:0o600});
const plist='<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>Label</key><string>com.milangrubor.coaching-sync</string><key>ProgramArguments</key><array><string>'+xml(node)+'</string><string>'+xml(app+'/mac-sync.mjs')+'</string><string>'+xml(app+'/sync.json')+'</string></array><key>RunAtLoad</key><true/><key>StartInterval</key><integer>300</integer><key>StandardOutPath</key><string>'+xml(app+'/sync.log')+'</string><key>StandardErrorPath</key><string>'+xml(app+'/sync-error.log')+'</string></dict></plist>';
writeFileSync(os.homedir()+'/Library/LaunchAgents/com.milangrubor.coaching-sync.plist',plist,{mode:0o600});
JS
sync_plist_path="$HOME/Library/LaunchAgents/com.milangrubor.coaching-sync.plist"
/bin/launchctl bootout "gui/$(id -u)" "$sync_plist_path" 2>/dev/null || true
/bin/launchctl bootstrap "gui/$(id -u)" "$sync_plist_path"
print "Automatic sync is installed. It checks every five minutes while your Mac is awake and logged in. Destination: $sync_destination"
