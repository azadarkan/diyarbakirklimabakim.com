const express = require("express");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const app = express();

// Yalnızca yerel döngü arayüzünde (127.0.0.1) dinle -> dış trafik sadece Nginx/Caddy reverse proxy üzerinden gelir
const HOST = process.env.HOST || "127.0.0.1";
app.set('port', Number(process.env.PORT) || 4321);
const IS_PROD = process.env.NODE_ENV === "production";

const DATA_DIR = path.join(__dirname, "data");
const ALLOWED_DATA_FILES = new Set([
  "site.json",
  "services.json",
  "faq.json",
  "about.json",
  "testimonials.json"
]);

/**
 * Yalnızca izinli JSON veri dosyalarını okur (path traversal önlemi).
 */
function readJson(filename) {
  if (!ALLOWED_DATA_FILES.has(filename)) {
    throw new Error("İzinsiz veri dosyası erişimi.");
  }
  const filePath = path.join(DATA_DIR, filename);
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

/* ==========================================================================
   UYGULAMA KATMANI GÜVENLİK AYARLARI
   ========================================================================== */

// Express parmak izini gizle
app.disable("x-powered-by");

// Sadece yerel reverse proxy (127.0.0.1 / ::1) üzerinden gelen X-Forwarded-* başlıklarına güven
app.set("trust proxy", "loopback");

// Güvenlik HTTP başlıkları (Helmet benzeri, harici bağımlılıksız)
app.use((req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
      "font-src 'self' https://cdn.jsdelivr.net https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "frame-src https://www.google.com https://maps.google.com",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join("; ")
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

/**
 * Basit ve hafif bellek içi hız sınırlayıcı (Rate Limiter).
 */
function createRateLimiter({ windowMs, maxRequests, message }) {
  const hits = new Map();

  // Süresi dolmuş kayıtları periyodik temizle (bellek sızıntısını önler)
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  cleanupTimer.unref();

  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const current = hits.get(ip);

    if (!current || current.resetAt <= now) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }

    current.count += 1;
    if (current.count > maxRequests) {
      const retryAfterSec = Math.ceil((current.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSec));

      if (req.path.startsWith("/api/")) {
        return res.status(429).json({
          success: false,
          message
        });
      }
      return res.status(429).send(message);
    }

    next();
  };
}

const generalLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 dakika
  maxRequests: 120,
  message: "Çok fazla istek gönderdiniz. Lütfen kısa süre sonra tekrar deneyin."
});

const contactLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 dakika
  maxRequests: 5,
  message: "Kısa sürede çok fazla servis talebi gönderildi. Lütfen 15 dakika sonra tekrar deneyin."
});

app.use(generalLimiter);

// View engine (EJS) ve güvenli statik dosya servisi
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(
  express.static(path.join(__dirname, "public"), {
    dotfiles: "deny",
    etag: true,
    maxAge: IS_PROD ? "7d" : 0
  })
);

// Gövde boyut sınırları (Payload flood / DoS önlemi)
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));

// Tüm EJS sayfalarında ortak kullanılacak genel değişkenler
app.use((req, res, next) => {
  res.locals.site = readJson("site.json");
  res.locals.currentYear = new Date().getFullYear();
  res.locals.activePage = "";
  res.locals.pageTitle = "";
  res.locals.pageDescription = "";
  next();
});

/* ==========================================================================
   SAYFA ROUTE'LARI (EJS)
   ========================================================================== */

// 1. Ana Sayfa
app.get("/", (req, res) => {
  const services = readJson("services.json");
  const faqs = readJson("faq.json");
  const about = readJson("about.json");
  const testimonials = readJson("testimonials.json");

  res.render("pages/index", {
    activePage: "home",
    pageTitle: "Ana Sayfa",
    pageDescription:
      "Klima Yaşar Usta - Klima bakım, montaj, demontaj, arıza onarım ve gaz dolumu teknik servisi.",
    featuredServices: services.filter((s) => s.featured),
    about,
    testimonials,
    previewFaqs: faqs.slice(0, 4)
  });
});

// 2. Hakkımızda
app.get("/hakkimizda", (req, res) => {
  const about = readJson("about.json");

  res.render("pages/about", {
    activePage: "about",
    pageTitle: "Hakkımızda",
    pageDescription:
      "Klima Yaşar Usta teknik servis ekibi, vizyonumuz, misyonumuz ve hizmet verdiğimiz klima markaları.",
    about
  });
});

// 3. Hizmetlerimiz
app.get("/hizmetlerimiz", (req, res) => {
  const services = readJson("services.json");
  const about = readJson("about.json");

  res.render("pages/services", {
    activePage: "services",
    pageTitle: "Hizmetlerimiz",
    pageDescription:
      "Periyodik klima bakımı, vakumlu klima montaj/demontaj, arıza onarım, gaz dolumu ve ticari klima servisi.",
    services,
    about
  });
});

// 4. Sıkça Sorulan Sorular
app.get("/sss", (req, res) => {
  const faqs = readJson("faq.json");

  res.render("pages/faq", {
    activePage: "faq",
    pageTitle: "Sıkça Sorulan Sorular",
    pageDescription:
      "Klima bakımı, soğutmama, su akıtma, gaz dolumu ve montaj hakkında sıkça sorulan sorular ve cevapları.",
    faqs
  });
});

// 5. İletişim
app.get("/iletisim", (req, res) => {
  const services = readJson("services.json");

  res.render("pages/contact", {
    activePage: "contact",
    pageTitle: "İletişim",
    pageDescription:
      "Klima Yaşar Usta iletişim bilgileri, çalışma saatleri ve online servis talep formu.",
    services
  });
});

/* ==========================================================================
   JSON API ENDPOINT'LERİ
   ========================================================================== */

app.get("/api/site", (req, res) => {
  res.json({ success: true, data: readJson("site.json") });
});

app.get("/api/services", (req, res) => {
  const services = readJson("services.json");
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const filtered = category
    ? services.filter((s) => s.category === category)
    : services;
  res.json({ success: true, count: filtered.length, data: filtered });
});

app.get("/api/faq", (req, res) => {
  const faqs = readJson("faq.json");
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const filtered = category
    ? faqs.filter((f) => f.category === category)
    : faqs;
  res.json({ success: true, count: filtered.length, data: filtered });
});

// Yardımcı metin temizleyici (kontrol karakterlerini ve aşırı uzunluğu keser)
function cleanField(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

// İletişim & Servis Talebi Gönderimi
app.post("/api/contact", contactLimiter, (req, res) => {
  // Cross-site spam / CSRF benzeri istekleri engelle (Origin varsa Host ile eşleşmeli)
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(403).json({
          success: false,
          message: "Geçersiz istek kaynağı."
        });
      }
    } catch {
      return res.status(403).json({
        success: false,
        message: "Geçersiz istek kaynağı."
      });
    }
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};

  // Honeypot bot koruması: gizli 'website' alanı doldurulduysa sessizce kabul edilmiş gibi dön
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return res.status(200).json({
      success: true,
      message: "Servis talebiniz başarıyla alındı. En kısa sürede sizinle iletişime geçeceğiz."
    });
  }

  const fullName = cleanField(body.fullName, 100);
  const phone = cleanField(body.phone, 25);
  const email = cleanField(body.email, 120);
  const district = cleanField(body.district, 100);
  const serviceType = cleanField(body.serviceType, 100);
  const brandModel = cleanField(body.brandModel, 100);
  const preferredDate = cleanField(body.preferredDate, 20);
  const message = cleanField(body.message, 1500);

  if (!fullName || !phone || !district || !serviceType || !message) {
    return res.status(400).json({
      success: false,
      message: "Lütfen tüm zorunlu alanları doldurun."
    });
  }

  if (!/^[0-9+\s()-]{7,25}$/.test(phone)) {
    return res.status(400).json({
      success: false,
      message: "Lütfen geçerli bir telefon numarası girin."
    });
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      success: false,
      message: "Lütfen geçerli bir e-posta adresi girin."
    });
  }

  if (preferredDate && !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
    return res.status(400).json({
      success: false,
      message: "Lütfen geçerli bir tarih seçin."
    });
  }

  const newRequest = {
    id: `REQ-${Date.now()}`,
    createdAt: new Date().toISOString(),
    fullName,
    phone,
    email,
    district,
    serviceType,
    brandModel,
    preferredDate,
    message
  };

  // Örnek JSON dosya kaydı (izinler 0600, maksimum 1000 kayıt ile sınırlı)
  const requestsFile = path.join(DATA_DIR, "contact-requests.json");
  let existing = [];
  if (fs.existsSync(requestsFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(requestsFile, "utf-8"));
      if (Array.isArray(parsed)) existing = parsed;
    } catch {
      existing = [];
    }
  }
  existing.push(newRequest);
  if (existing.length > 1000) {
    existing = existing.slice(-1000);
  }
  fs.writeFileSync(requestsFile, JSON.stringify(existing, null, 2), {
    encoding: "utf-8",
    mode: 0o600
  });

  return res.status(201).json({
    success: true,
    message: "Servis talebiniz başarıyla alındı. En kısa sürede sizinle iletişime geçeceğiz.",
    data: { id: newRequest.id }
  });
});

// 404 Sayfa Bulunamadı
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({
      success: false,
      message: "İstenen API uç noktası bulunamadı."
    });
  }
  res.status(404).render("pages/404", {
    activePage: "",
    pageTitle: "Sayfa Bulunamadı",
    pageDescription: "Aradığınız sayfa bulunamadı."
  });
});

// Merkezi Hata Yakalayıcı (İstemciye stack trace sızdırmaz)
app.use((err, req, res, next) => {
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      message: "Gönderilen veri boyutu çok büyük."
    });
  }
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      success: false,
      message: "Geçersiz JSON formatı."
    });
  }

  console.error("[Sunucu Hatası]", IS_PROD ? err.message : err);

  if (req.path.startsWith("/api/")) {
    return res.status(500).json({
      success: false,
      message: "Sunucuda beklenmeyen bir hata oluştu."
    });
  }
  res.status(500).send("Sunucuda beklenmeyen bir hata oluştu.");
});

/* ==========================================================================
   SUNUCU BAŞLATMA VE GÜVENLİ KAPATMA (Graceful Shutdown)
   ========================================================================== */

   /*
const server = app.listen(app.get('port'), '127.0.0.1', () => {
  console.log('Express server listening on port ' + app.get('port'));
});
*/
const server = app.listen(app.get("port"), HOST, () => {
  console.log(`Express server listening on http://${HOST}:${app.get("port")}`);
});

function shutdown(signal) {
  console.log(`${signal} alındı, sunucu kapatılıyor...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
