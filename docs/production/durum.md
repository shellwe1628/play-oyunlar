# Durum

Tarih: 2026-12-25, dal: `claude/intelligent-lamport-pqmifl` (hedefi `retention-gorevler`)

## 1.3: canlı maçlar (hazırlanıyor, yayında değil)

| Oyun | Yeni |
|---|---|
| Sallanan Okçular | Arena: yatay ekranda, uzak iki adada sırayla atış; her tur rüzgâr değişir, enerjiyle güçlendirme alınır |
| Fosil Şansı | Canlı kazı yarışı: aynı zemin, aynı 60 saniye |
| Kıvılcım | Canlı tırmanış: aynı kuyu, rakip hayalet olarak görünür, iki raunt alan kazanır |

- Üçünde de hızlı eşleşme, oda koduyla arkadaş maçı ve dört seviyeli bilgisayar rakip. Hesap ve yazışma yok.
- Sunucu `apps/online` (Cloudflare Workers). Henüz kurulmadı: adresi yokken yalnız bilgisayar rakipler görünür.
- Yayına alma adımları ve sınırlar: `docs/production/canli-mac.md`.

## 1.2 güncellemesi

| Oyun | Yeni |
|---|---|
| Fosil Şansı | Devler Salonu: 6 iskelet, 46 kemik, canlanan devler ve kalıcı bonuslar. 60 saniyelik meydan okuma kazısı. Kayıt v5 |
| Kıvılcım | Hayalet yarışı: en iyi koşun yanında uçar. Sonsuz ve Dalış'ta meydan okuma |
| Sallanan Okçular | Düello: beş rakibe karşı ya da tek telefonda iki kişi. Sade yayla meydan okuma koşusu |

- **Meydan okuma bağlantısı** (`packages/core/src/challenge.ts`): 12 karakterlik kod; oyun, mod, tohum ve skor taşır. İsim ya da serbest metin yoktur, kod sahte olabileceği için ödül vermez. Sayfaları `docs/meydan/` altındadır ve oyunlar.carsihani.me üzerinden yayımlanır: 24 Aralık 2026'da siteye eklendi (`d8d59a7`). Site varsayılan daldan yayımlanır: sayfalar değişirse oraya da girmeli.
- Google Play sayfaları herkese açılınca `docs/meydan/meydan.js` içindeki `PLAY_LIVE` bayrakları açılır.
- Paylaşım ve bağlantı eklentisi: `tools/ipa/LinkPlugin.swift`, `tools/aab/LinkPlugin.java`. Gerçek telefonda denenmedi.
- Mağaza afişlerine her oyun için yeni özelliğin afişi eklendi (2. sırada). Sürümler `store/apps.json` içinde 1.2.0. App Store: üç oyunun 1.2.0 sürümü 24 Aralık 2026'da incelemeye gönderildi (fosil 515223, kıvılcım 515227, okçu 515230; onaylanınca kendiliğinden yayına girer). Google Play'e 1.2 henüz yüklenmedi.

## 1.1 güncellemesi (App Store'da yayında)

| Oyun | Yeni görünüm | Yeni oynanış |
|---|---|---|
| Fosil Şansı | Taş, kemik ve kehribar; bulgu kazı ekranını kapatmaz | Beceri ağacı, 3,5 sn matkap (sert damarı da deler), haftalık hediyeler |
| Sallanan Okçular | Turnuva çadırı: meşe, kumaş, halat; Blender'da baştan modellenen karakterler, kostümler ve yüz ifadeleri; yeni Rütbeler sekmesi | Macera haritası (seçkin, sandık, dinlenme), haftalık hediyeler |
| Kıvılcım | Havai fişek atölyesi: sıcak tüp düğmeler, yanan fitil çubuklar, yanan kâğıt kartlar | Kalkan, mıknatıs, yavaş zaman (Sonsuz ve Dalış), haftalık hediyeler |

Eski kayıtlar korunur; uygulama, reklam ve sıralama kimlikleri aynıdır. 1.1.0, App Store'da üç oyun için yayında;
Google Play'de alpha kanalında taslak. Gerçek telefonda deneme yapılmadı. Aşağıdaki bölümler 2026-11-18 tarihlidir.

## Yayındaki üç oyun

İlk partideki üç oyundan yalnızca Fossil Odds beğenildi. Yavaş bulunan iki oyun
(Lantern Shift, Ink Tide) `archive/` altına kaldırıldı; yerlerine CrazyGames
tarzında iki hızlı oyun yapıldı. Üçü de görsel ve içerik turlarından geçti.

| Oyun | Klasör | Tür | İçerik | Birim testi |
|---|---|---|---|---|
| Fossil Odds (Fosil Şansı) | `games/fosil` | Koleksiyon / tıklama | 10 katman, seferler, 12 rütbe, günlük kazı, hedefler | 118 |
| Noodle Archers (Sallanan Okçular) | `games/okcu` | Ragdoll okçuluk | 4 bölüm × 7 aşama, patronlar, +20'ye kadar dövülen ve seviyesine göre parlayan yay, 12 rütbe | 131 |
| Sparkrise (Kıvılcım) | `games/kivilcim` | Tek dokunuş refleks | 4 dünyada 40 bölüm, elmasla alınan 22 iz, yıldızlar, 12 rütbe | 156 |

Ortak çekirdek (`packages/core`): 118 birim testi. `npm run gate` tüm oyunlarda
yeşil (son tam koşu `7b312f1` üzerinde).

Rütbe sistemleri kişiseldir: oyuncunun kendi ilerlemesinden hesaplanır, sunucu ve
sahte oyuncu yoktur. Çevrimiçi sıralama için Play Games Services gerekir; yapılmadı.

## Test APK'ları

- `npm run apk -- all` dört APK üretir: toplu paket ve oyun başına birer tane.
- `.github/workflows/test-apk.yml` bunları `test-latest` sürümüne yükler. Uygulama
  açılışta bu sürüme bakar, yenisi varsa bildirim gösterir, dokununca indirip kurar.
- Dal `main` ile birleşene kadar iş akışı elle tetiklenir.

## Google Play

Hazır olanlar: imzalı AAB üretimi (`npm run aab -- <slug>`), yükleme iş akışı
(`.github/workflows/play-yukle.yml`), üç oyunun TR ve EN mağaza metinleri, simgeleri,
tanıtım görselleri ve ekran görüntüleri (`store/`), gizlilik sayfaları
(`docs/gizlilik/`). Adımlar: `docs/production/play-yayin.md`.

Yükleme iş akışı hiç çalıştırılmadı. Hesap sahibinin yapması gerekenler: Play
Console'da üç uygulamayı oluşturmak, dört depo sırrını eklemek, GitHub Pages'i
açmak, Console formlarını doldurmak.

## Bilinen açıklar

- **Hiçbir oyun gerçek telefonda doğrulanmadı:** kare hızı, ses seviyeleri,
  titreşim, geri tuşu ve güncelleme akışının indirme, izin ve kurulum adımları.
- Reklam sağlayıcısı bağlı değil; test derlemelerinde ödüller anında verilir.
  Uygulama içi satın alma yok. Analitik olayları hiçbir yere gitmiyor.
- iOS için iş akışı yok.
- Mixamo MCP yalnızca kullanıcının kendi bilgisayarında çalışır ve 3B içindir;
  oyunların 2B, kodla çizilen görsellerinde kullanılmadı.
