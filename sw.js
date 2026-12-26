
"use strict";

/* ============================================================
   GANIME ADMIN — SERVICE WORKER
   Caché estática y actualización automática
   No almacena sesiones ni respuestas de Supabase.
   ============================================================ */

const CACHE_NAME = "ganime-admin-static-v1";

const STATIC_FILES = [
  "./",
  "./index.html",
  "./login.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/app.js",
  "./js/panel.js",
  "./icons/logo.png"
];

/* INSTALACIÓN */

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    await Promise.allSettled(
      STATIC_FILES.map(async (file) => {
        try {
          const response = await fetch(file, {
            cache: "reload"
          });

          if (response.ok) {
            await cache.put(file, response);
          }
        } catch (error) {
          console.warn(
            "[GaNime Admin] No se pudo almacenar:",
            file
          );
        }
      })
    );

    await self.skipWaiting();
  })());
});

/* ACTIVACIÓN Y LIMPIEZA */

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys.map((key) => {
        if (
          key.startsWith("ganime-admin-") &&
          key !== CACHE_NAME
        ) {
          return caches.delete(key);
        }
      })
    );

    await self.clients.claim();
  })());
});

/* SOLICITUDES */

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // No interceptar servicios externos ni Supabase.
  if (url.origin !== self.location.origin) return;

  // No almacenar autenticación ni APIs.
  if (
    url.pathname.includes("/auth/") ||
    url.pathname.includes("/rest/") ||
    url.pathname.includes("/storage/") ||
    url.pathname.includes("/functions/")
  ) {
    return;
  }

  // Navegación: priorizar siempre la versión online.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);

        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }

        return response;
      } catch (error) {
        const cachedPage = await caches.match(request);

        if (cachedPage) return cachedPage;

        const fallback = await caches.match("./login.html");

        if (fallback) return fallback;

        return new Response(
          "GaNime Admin no está disponible sin conexión.",
          {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          }
        );
      }
    })());

    return;
  }

  // Archivos estáticos: red primero, caché como respaldo.
  event.respondWith((async () => {
    try {
      const response = await fetch(request);

      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }

      return response;
    } catch (error) {
      const cached = await caches.match(request);

      if (cached) return cached;

      return new Response("", { status: 503 });
    }
  })());
});
