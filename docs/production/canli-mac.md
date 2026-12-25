# Canlı maçları yayına alma

Oyunlar sunucu adresi olmadan da eksiksizdir: canlı maç sayfasında yalnız bilgisayar rakipler görünür.
Adres derlemeye konunca "Rakip bul" ve "Arkadaşınla" açılır.

1. **Cloudflare** (ücretsiz): hesap açılır, `apps/online` klasöründe `npm run deploy` çalıştırılır.
   Çıkan adres `https://oyun-online.<ad>.workers.dev` biçimindedir (ayrıntı: `apps/online/README.md`).
2. **Deneme:** `node apps/online/tests/live.mjs wss://oyun-online.<ad>.workers.dev 1`. Bütün maçları gerçek
   sunucuda oynar ve `ok` yazar.
3. **Adres:** `store/apps.json` içinde her oyuna `"online": "wss://oyun-online.<ad>.workers.dev"` eklenir.
   Derleme araçları adresi pakete koyar ve paketi denetler: başka bir adres varsa ya da bu yoksa derleme durur.
4. **Gizlilik metni:** `docs/gizlilik/` ve `docs/destek/` siteye (varsayılan dal) girer. Uygulama yayımlanmadan önce.
5. **Mağaza formları:** Play'de Veri güvenliği (B6) ve içerik derecelendirmesi (B4), App Store'da inceleme notu.
6. Sürüm 1.3.0 yapılır, derlenir ve gönderilir.

## Sınırlar

- Ücretsiz planın günlük sınırları (developers.cloudflare.com, Durable Objects pricing, Aralık 2026): 100.000 istek
  (gelen 20 soket iletisi 1 istek sayılır), 100.000 satır yazma, 13.000 GB-sn çalışma. Boşta bekleyen oda süre yakmaz.
  Hesaba göre bu günde kabaca 1.000 maça yeter (ölçülmedi). Sınır dolunca yeni bağlantılar 00:00 UTC'ye kadar hata
  alır, oyun "Bağlantı yok" deyip bilgisayarı önerir.
- Adres başına hız sınırı (`ratelimits`, wrangler.jsonc) ücretsiz planda kabul edilmezse o satır silinir; sunucu
  onsuz da çalışır.
- Kural değişirse sürüm numarası artırılır (`ARENA.version`, `RACES[…].version`): eski uygulama yeniyle eşleşmez.
- Yarışlarda puan telefonun sözüdür, sunucu yalnız olamayacak olanı geri çevirir. Bu yüzden yarış para
  kazandırmaz ve sıralamaya girmez. Okçuların maçında ise her hamleyi sunucu kendisi hesaplar.
