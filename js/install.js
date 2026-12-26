
"use strict";

/* ============================================================
   GANIME ADMIN — INSTALADOR PWA
   Android: instalación directa mediante beforeinstallprompt.
   iPhone/iPad: instrucciones para añadir a pantalla de inicio.
   Oculta el botón cuando la aplicación ya está instalada.
   ============================================================ */

(() => {
  const INSTALL_CONFIG = {
    appName: "GaNime Admin",
    icon: "./icons/logo.png"
  };

  let deferredPrompt = null;
  let installButton = null;
  let modal = null;

  const isIOS = () => {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  };

  const isStandalone = () => {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      navigator.standalone === true;
  };

  /* ============================================================
     ESTILOS
     ============================================================ */

  function addStyles() {
    if (document.getElementById("ganime-install-styles")) return;

    const style = document.createElement("style");
    style.id = "ganime-install-styles";

    style.textContent = `
      #ganime-install-button {
        position: fixed;
        right: 18px;
        bottom: 20px;
        z-index: 99990;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 9px;
        padding: 13px 19px;
        border: 1px solid #a855f7;
        border-radius: 999px;
        background: linear-gradient(135deg, #21102f, #090811);
        color: #ffffff;
        font-family: Inter, Arial, sans-serif;
        font-size: 13px;
        font-weight: 800;
        letter-spacing: .4px;
        box-shadow: 0 5px 25px rgba(168,85,247,.35);
        cursor: pointer;
        transition: transform .2s, box-shadow .2s;
      }

      #ganime-install-button:active {
        transform: scale(.95);
      }

      #ganime-install-button .install-icon {
        font-size: 19px;
        line-height: 1;
      }

      #ganime-install-button[hidden] {
        display: none !important;
      }

      #ganime-install-overlay {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(0,0,0,.82);
        backdrop-filter: blur(9px);
        -webkit-backdrop-filter: blur(9px);
      }

      #ganime-install-modal {
        width: 100%;
        max-width: 370px;
        padding: 25px 22px;
        border: 1px solid rgba(168,85,247,.55);
        border-radius: 22px;
        background: #100d19;
        color: #fff;
        font-family: Inter, Arial, sans-serif;
        text-align: center;
        box-shadow: 0 15px 55px rgba(0,0,0,.6);
        animation: ganimeInstallIn .22s ease-out;
      }

      @keyframes ganimeInstallIn {
        from {
          opacity: 0;
          transform: translateY(12px) scale(.97);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      #ganime-install-modal .install-logo {
        width: 76px;
        height: 76px;
        object-fit: contain;
        border-radius: 18px;
        margin-bottom: 12px;
      }

      #ganime-install-modal h2 {
        margin: 0 0 9px;
        color: #c084fc;
        font-size: 21px;
        font-weight: 800;
      }

      #ganime-install-modal p {
        margin: 0 0 18px;
        color: #c9c3d4;
        font-size: 13px;
        line-height: 1.6;
      }

      #ganime-install-modal .install-steps {
        padding: 15px;
        margin: 0 0 19px;
        border: 1px solid rgba(168,85,247,.22);
        border-radius: 14px;
        background: #191425;
        text-align: left;
      }

      #ganime-install-modal .install-step {
        display: flex;
        gap: 11px;
        align-items: flex-start;
        margin: 10px 0;
        color: #eee9f5;
        font-size: 13px;
        line-height: 1.5;
      }

      #ganime-install-modal .step-number {
        flex: 0 0 24px;
        width: 24px;
        height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        background: #7e22ce;
        color: white;
        font-weight: 800;
      }

      #ganime-install-modal .install-close {
        width: 100%;
        padding: 13px;
        border: 0;
        border-radius: 12px;
        background: linear-gradient(135deg, #9333ea, #6b21a8);
        color: white;
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
      }

      #ganime-install-modal .install-note {
        margin-top: 13px;
        color: #91889f;
        font-size: 11px;
      }

      @media (max-width: 480px) {
        #ganime-install-button {
          right: 14px;
          bottom: 16px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* ============================================================
     BOTÓN
     ============================================================ */

  function createButton() {
    if (installButton) return;

    installButton = document.createElement("button");
    installButton.id = "ganime-install-button";
    installButton.type = "button";
    installButton.setAttribute("aria-label", "Instalar GaNime Admin");

    installButton.innerHTML = `
      <span class="install-icon">⇩</span>
      <span>INSTALAR ADMIN</span>
    `;

    installButton.addEventListener("click", handleInstallClick);

    document.body.appendChild(installButton);
  }

  /* ============================================================
     MODAL DE INSTRUCCIONES
     ============================================================ */

  function showInstructions() {
    closeModal();

    modal = document.createElement("div");
    modal.id = "ganime-install-overlay";

    const ios = isIOS();

    const instructions = ios
      ? `
        <div class="install-step">
          <span class="step-number">1</span>
          <span>Abre esta página en <strong>Safari</strong>.</span>
        </div>
        <div class="install-step">
          <span class="step-number">2</span>
          <span>Pulsa el botón <strong>Compartir</strong> de Safari.</span>
        </div>
        <div class="install-step">
          <span class="step-number">3</span>
          <span>Selecciona <strong>Añadir a pantalla de inicio</strong>.</span>
        </div>
        <div class="install-step">
          <span class="step-number">4</span>
          <span>Confirma pulsando <strong>Añadir</strong>.</span>
        </div>
      `
      : `
        <div class="install-step">
          <span class="step-number">1</span>
          <span>Abre el menú de Chrome (⋮).</span>
        </div>
        <div class="install-step">
          <span class="step-number">2</span>
          <span>Selecciona <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.</span>
        </div>
        <div class="install-step">
          <span class="step-number">3</span>
          <span>Confirma la instalación.</span>
        </div>
      `;

    modal.innerHTML = `
      <div id="ganime-install-modal" role="dialog"
           aria-modal="true" aria-labelledby="ganime-install-title">

        <img class="install-logo"
             src="${INSTALL_CONFIG.icon}"
             alt="GaNime">

        <h2 id="ganime-install-title">Instalar GaNime Admin</h2>

        <p>
          Añade el administrador a tu dispositivo para acceder
          fácilmente desde tu pantalla de inicio.
        </p>

        <div class="install-steps">
          ${instructions}
        </div>

        <button class="install-close" type="button">
          ENTENDIDO
        </button>

        <div class="install-note">
          GaNime Admin · Aplicación web
        </div>
      </div>
    `;

    modal.addEventListener("click", event => {
      if (event.target === modal) closeModal();
    });

    modal.querySelector(".install-close")
      .addEventListener("click", closeModal);

    document.body.appendChild(modal);
  }

  function closeModal() {
    if (modal) {
      modal.remove();
      modal = null;
    }
  }

  /* ============================================================
     INSTALACIÓN
     ============================================================ */

  async function handleInstallClick() {
    if (isStandalone()) {
      updateButtonVisibility();
      return;
    }

    if (isIOS()) {
      showInstructions();
      return;
    }

    if (!deferredPrompt) {
      showInstructions();
      return;
    }

    try {
      deferredPrompt.prompt();

      const choice = await deferredPrompt.userChoice;

      if (choice && choice.outcome === "accepted") {
        installButton.hidden = true;
      }

      deferredPrompt = null;
    } catch (error) {
      console.error("Error al iniciar la instalación:", error);
      showInstructions();
    }
  }

  /* ============================================================
     DETECTAR SI YA ESTÁ INSTALADA
     ============================================================ */

  function updateButtonVisibility() {
    if (!installButton) return;

    if (isStandalone()) {
      installButton.hidden = true;
      closeModal();
      return;
    }

    installButton.hidden = false;
  }

  /* ============================================================
     EVENTOS PWA
     ============================================================ */

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();

    deferredPrompt = event;

    updateButtonVisibility();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;

    if (installButton) {
      installButton.hidden = true;
    }

    closeModal();
  });

  const standaloneQuery = window.matchMedia(
    "(display-mode: standalone)"
  );

  if (standaloneQuery.addEventListener) {
    standaloneQuery.addEventListener("change", updateButtonVisibility);
  } else if (standaloneQuery.addListener) {
    standaloneQuery.addListener(updateButtonVisibility);
  }

  window.addEventListener("pageshow", updateButtonVisibility);
  window.addEventListener("focus", updateButtonVisibility);
  document.addEventListener("visibilitychange", updateButtonVisibility);

  /* ============================================================
     INICIALIZACIÓN
     ============================================================ */

  function init() {
    if (!document.body) return;

    addStyles();
    createButton();
    updateButtonVisibility();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
