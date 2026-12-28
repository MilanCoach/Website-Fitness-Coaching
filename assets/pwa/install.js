import {installText as it,startInstallTranslations} from './install-locale.js';
import {getLanguage} from '../i18n/core.js';
import {startPWAUpdates} from './update.js';

    (async () => {
      'use strict';
      const $ = id => document.getElementById(id);
      let installationReady=false;
      const translations=startInstallTranslations({onChange:()=>{if(!installationReady)return;updateAndroid();if($('ios-guide').open)drawGuide();refreshLanguageLinks();}});
      function refreshLanguageLinks(){for(const link of document.querySelectorAll('a[href]')){try{const url=new URL(link.href);if(url.origin===websiteOrigin||url.origin===appOrigin){url.searchParams.set('lang',getLanguage());link.href=url.href;}}catch{}}}
      const config=await fetch('/pwa-config.json',{cache:'no-store'}).then(response=>{if(!response.ok)throw new Error('Installation configuration unavailable');return response.json();});
      const websiteOrigin=config.websiteOrigin,appOrigin=config.appOrigin,onAppHost=location.origin===appOrigin,installUrl=appOrigin+'/install'+location.search;
      if(onAppHost){const manifest=document.createElement('link');manifest.rel='manifest';manifest.href='/manifest.webmanifest';document.head.append(manifest);const iconLink=document.createElement('link');iconLink.rel='apple-touch-icon';iconLink.href='/assets/pwa/icon-180.png';document.head.append(iconLink);startPWAUpdates({ready:true,canReload:()=>!document.querySelector('dialog[open]')});}
      document.querySelector('.qr').src='/assets/pwa/'+(config.websiteOrigin.includes('sandbox.')?'install-qr-sandbox.svg':'install-qr.svg');
      document.querySelector('.qr').alt=it('QR code for {url}',{url:websiteOrigin+'/app'});
      const ua = navigator.userAgent;
      const actualDevice = /iPhone|iPod/.test(ua) ? 'ios' : /Android/.test(ua) && /Mobile/.test(ua) ? 'android' : 'desktop';
      const inAppBrowser = /FBAN|FBAV|Instagram|MicroMessenger|WhatsApp|Snapchat|TikTok|BytedanceWebview|; wv\)/i.test(ua);
      const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
      const icon = document.querySelector('.app-icon').getAttribute('src');
      let platform = actualDevice === 'android' ? 'android' : 'ios';
      let device = actualDevice;
      let installBusy = false;
      let installFeedback = '';
      let guideStep = 0;
      let safariLayout = 'share';
      let pageMenuOpen = false;
      let opener = null;
      const svg = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';

      // Retain environment boundaries. Local preview links point to production;
      // a sandbox-hosted integration must never navigate to the live app.
      document.querySelectorAll('a[href^="https://milangrubor.com/"]').forEach(a => a.href = a.href.replace('https://milangrubor.com', websiteOrigin));
      document.querySelectorAll('[data-app-link]').forEach(a => a.href = appOrigin + '/'+location.search);
      $('android-continue').href = installUrl;

      function selectPlatform(value, focus = false) {
        platform = value;
        for (const p of ['ios', 'android']) {
          $(p + '-tab').setAttribute('aria-selected', String(p === value));
          $(p + '-tab').tabIndex = p === value ? 0 : -1;
          $(p + '-panel').hidden = p !== value;
        }
        updateAndroid();
        if (focus) $(value + '-tab').focus();
      }
      document.querySelectorAll('[role="tab"]').forEach(tab => tab.addEventListener('click', () => selectPlatform(tab.id === 'ios-tab' ? 'ios' : 'android')));
      document.querySelector('.tabs').addEventListener('keydown', event => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        event.preventDefault();
        selectPlatform(event.key === 'Home' ? 'ios' : event.key === 'End' ? 'android' : platform === 'ios' ? 'android' : 'ios', true);
      });
      function setDevice(value) {
        device = value === 'auto' ? actualDevice : value;
        document.body.classList.toggle('device-mobile', device !== 'desktop');
        document.body.classList.toggle('device-desktop', device === 'desktop');
        if (device !== 'desktop') selectPlatform(device);
        else updateAndroid();
      }

      function updateAndroid() {
        document.querySelector('.qr').alt=it('QR code for {url}',{url:websiteOrigin+'/app'});
        const embedded = inAppBrowser;
        const installed = onAppHost && (window.mgInstallation.installed || isStandalone());
        const ready = device === 'android' && onAppHost && !!window.mgInstallation.prompt && !installed && !embedded;
        $('browser-notice').hidden = !embedded;
        $('browser-notice-text').textContent = it('Use {browser}. Open this link in your browser using this app’s menu, or copy it below.',{browser:platform === 'ios' ? it('Safari on your iPhone') : it('Chrome on Android')});
        $('android-install').hidden = !ready;
        $('android-install').disabled = installBusy;
        $('android-continue').hidden = onAppHost || installed;
        $('android-open').hidden = embedded || (!installed && (ready || (!onAppHost)));
        $('android-helper').hidden = !ready && !installed;
        $('android-helper').textContent = installed ? it("Use the app icon on your Home Screen for the installed experience.") : it("Chrome will ask you to confirm.");
        $('android-status').textContent = installFeedback;
        if (installed) {
          $('android-summary').innerHTML = 'Open MG Coaching from your <strong>Home Screen</strong> and sign in with your passkey.';
        } else if (ready || device === 'desktop') {
          $('android-summary').innerHTML = 'Tap <strong>Install MG Coaching</strong>, then confirm in Chrome. Open the new app icon and sign in with your passkey.';
        } else if (embedded) {
          $('android-summary').textContent = it("Continue in Chrome to install MG Coaching and sign in with your passkey.");
        } else if (!onAppHost) {
          $('android-summary').textContent = it("Continue to the MG Coaching installation page in Chrome on your phone.");
        } else {
          $('android-summary').textContent = it("If Chrome doesn’t offer an install button, use its browser menu to install MG Coaching. You can also open the app online.");
        }
      }
      window.addEventListener('mg-install-state', () => {
        if (window.mgInstallation.installed) installFeedback = it("Installation confirmed. Open MG Coaching from your Home Screen.");
        updateAndroid();
      });

      function openDialog(id, source) {
        opener = source || document.activeElement;
        $(id).showModal();
        document.body.classList.add('modal-open');
      }
      function closeDialog(id) { $(id).close(); }
      document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeDialog(button.dataset.close)));
      document.querySelectorAll('dialog').forEach(dialog => {
        dialog.addEventListener('close', () => {
          document.body.classList.remove('modal-open');
          if (opener && opener.isConnected && opener.getClientRects().length) opener.focus();
        });
        dialog.addEventListener('click', event => {
          if (event.target !== dialog) return;
          const box = dialog.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
        });
      });
      $('android-install').addEventListener('click', async event => {
        const pending = window.mgInstallation.prompt;
        if (!onAppHost || !pending || installBusy) return;
        installBusy = true;
        window.mgInstallation.prompt = null; // Each captured event can be used once.
        $('android-install').disabled = true;
        try {
          await pending.prompt(); // Called directly from the user gesture.
          const choice = await pending.userChoice;
          installFeedback = window.mgInstallation.installed
            ? it("Installation confirmed. Open MG Coaching from your Home Screen.")
            : choice.outcome === 'accepted'
              ? it("Installation requested. Once it finishes, open MG Coaching from your Home Screen.")
              : it("Installation cancelled. You can still install from Chrome’s menu below.");
        } catch {
          installFeedback = it("Chrome couldn’t open the install prompt. Use the browser menu below.");
        } finally {
          installBusy = false;
          updateAndroid();
          $('android-status').focus();
        }
      });

      const guide = [
        { title: it("Find the Share button"), text: 'In Safari, tap <b>Share</b> ' + svg('share') + '.', help: it("If Safari shows a Page Menu instead, open it and choose Share.") },
        { title: it("Add to Home Screen"), text: 'Scroll down the Share menu and tap <b>Add to Home Screen</b>.', help: it("Can’t find it? Scroll to Edit Actions to add it to the list.") },
        { title: it("Confirm with Add"), text: 'Leave <b>Open as Web App</b> switched on if shown, then tap <b>Add</b>.', help: it("Afterwards, open MG Coaching from your Home Screen and sign in.") },
        { title: it("You know where to tap."), text: 'Follow those steps in <b>Safari</b>, then open MG Coaching from your Home Screen.', help: it("This guide is an illustration. Tapping here doesn’t install the app.") }
      ];
      function drawGuide() {
        const item = guide[guideStep];
        $('guide-step-count').textContent = guideStep === 3 ? it("Guide complete") : it('Step {step} of 3',{step:guideStep+1});
        $('guide-step-title').textContent = item.title;
        $('guide-step-text').innerHTML = guideStep === 0 && safariLayout === 'compact' ? 'Tap Safari’s <b>Page Menu</b>, then choose <b>Share</b> ' + svg('share') + '.' : item.text;
        $('guide-step-help').textContent = item.help;
        $('safari-layout').hidden = guideStep !== 0;
        $('guide-dots').hidden = guideStep === 3;
        $('guide-back').hidden = guideStep === 0;
        $('guide-next').innerHTML = guideStep === 3 ? it("Got it") : 'Next ' + svg('arrow');
        document.querySelectorAll('[data-step]').forEach(button => {
          if (Number(button.dataset.step) === guideStep) button.setAttribute('aria-current','step');
          else button.removeAttribute('aria-current');
        });
        document.querySelectorAll('[data-layout]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.layout === safariLayout)));
        const start = '<div class="statusbar" aria-hidden="true"><span>9:41</span><span class="island"></span><span>••• ▰</span></div>';
        const appPage = '<div class="phone-content" aria-hidden="true"><img src="' + icon + '" alt=""><h4>MG Coaching</h4><p>Training. Nutrition. Coaching.</p><div class="mock-pill"></div><div class="mock-pill short"></div></div>';
        const shareControl = safariLayout === 'compact' ? '<button class="mock-control hotspot" id="mock-page-menu" aria-label="Illustration: open Safari Page Menu">•••</button>' : '<button class="mock-control hotspot" id="mock-share" aria-label="Illustration: tap Share">' + svg('share') + '</button>';
        const toolbar = '<div class="browser-toolbar"><div class="mock-address">' + svg('lock') + ' app.milangrubor.com</div>' + (guideStep === 0 ? shareControl : '<span class="mock-control" aria-hidden="true">' + svg('share') + '</span>') + '</div>';
        let body = start + appPage + toolbar + '<div class="home-indicator" aria-hidden="true"></div>';
        if (guideStep === 0) {
          body += '<span class="mock-target-label" aria-hidden="true">' + (safariLayout === 'compact' ? it("Page Menu") : it("Share")) + svg('arrow') + '</span>';
          if (pageMenuOpen && safariLayout === 'compact') body += '<div class="page-menu"><button class="mock-row hotspot" id="mock-share" aria-label="Illustration: choose Share">Share ' + svg('share') + '</button></div>';
        } else if (guideStep === 1) {
          body += '<div class="mock-overlay"><div class="mock-sheet"><div class="sheet-handle" aria-hidden="true"></div><div class="sheet-site"><img src="' + icon + '" alt=""><div><strong>MG Coaching</strong><small>app.milangrubor.com</small></div></div><div class="mock-apps" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div><div class="mock-row" aria-hidden="true">Copy <span>▢</span></div><div class="mock-row" aria-hidden="true">Add to Reading List <span>＋</span></div><button class="mock-row hotspot" id="mock-add-home" aria-label="Illustration: Add to Home Screen">Add to Home Screen ' + svg('plus') + '</button><p class="sheet-hint">Scroll down in Safari’s actions list</p></div></div>';
        } else if (guideStep === 2) {
          body += '<div class="add-screen"><div class="add-top"><span>Cancel</span><strong>Add to Home Screen</strong><button class="hotspot" id="mock-confirm-add" aria-label="Illustration: confirm Add">Add</button></div><div class="add-preview"><img src="' + icon + '" alt=""><div><strong>MG Coaching</strong><small>app.milangrubor.com</small></div></div><div class="add-name" aria-hidden="true">MG Coaching</div><div class="web-app-switch"><span>Open as Web App</span><span class="mock-switch" aria-label="Open as Web App: on"></span></div><p class="mock-info">If this option appears, keep it switched on to open MG Coaching as an app.</p></div>';
        } else {
          body += '<div class="guide-end"><img src="' + icon + '" alt=""><h4>Ready for your<br>Home Screen.</h4><p>Follow the steps in Safari.<br>Then open the app and sign in.</p></div>';
        }
        const previousIllustrationFocus = $('phone-illustration').contains(document.activeElement);
        $('phone-illustration').innerHTML = body;
        if ($('mock-page-menu')) $('mock-page-menu').addEventListener('click', () => { pageMenuOpen = true; drawGuide(); $('mock-share').focus(); });
        for (const id of ['mock-share','mock-add-home','mock-confirm-add']) if ($(id)) $(id).addEventListener('click', () => { guideStep++; pageMenuOpen = false; drawGuide(); });
        if (previousIllustrationFocus) $('guide-next').focus();
      }
      $('show-guide').addEventListener('click', event => { guideStep = 0; pageMenuOpen = false; drawGuide(); openDialog('ios-guide',event.currentTarget); });
      $('guide-next').addEventListener('click', () => { if (guideStep === 3) closeDialog('ios-guide'); else { guideStep++; pageMenuOpen = false; drawGuide(); } });
      $('guide-back').addEventListener('click', () => { guideStep = Math.max(0, guideStep - 1); pageMenuOpen = false; drawGuide(); if (guideStep === 0) $('guide-next').focus(); });
      document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => { guideStep = Number(button.dataset.step); pageMenuOpen = false; drawGuide(); }));
      document.querySelectorAll('[data-layout]').forEach(button => button.addEventListener('click', () => { safariLayout = button.dataset.layout; pageMenuOpen = false; drawGuide(); }));

      $('theme').addEventListener('click', () => {
        const light = document.body.classList.toggle('light');
        $('theme').setAttribute('aria-label',light ? it("Use OLED black mode") : it("Use light mode"));
        document.querySelector('meta[name="theme-color"]').content = light ? '#faf9f7' : '#000000';
      });
      document.querySelectorAll('[data-copy]').forEach(button => button.addEventListener('click', async () => {
        const targetUrl=new URL(button.dataset.copy === 'app' ? appOrigin+'/install'+location.search : websiteOrigin+'/app'+location.search);targetUrl.searchParams.set('lang',getLanguage());const url=targetUrl.href;
        try {
          await navigator.clipboard.writeText(url);
          const original = button.dataset.originalLabel || button.textContent;
          button.dataset.originalLabel = original;
          button.textContent = it("Link copied");
          setTimeout(() => { button.textContent = original; },2500);
        } catch {
          const prefix = button.dataset.copy === 'app' ? 'phone' : 'desktop';
          $(prefix + '-copy-fallback').hidden = false;
          const input = $(prefix + '-copy-input');
          input.value = url; input.focus(); input.select();
        }
      }));
      selectPlatform(platform);
      setDevice('auto');
      installationReady=true;
      refreshLanguageLinks();
      translations.translate();
    })().catch(error=>{document.getElementById('android-status').textContent=error.message;});
