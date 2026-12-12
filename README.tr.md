# Oyun Güncelleme Takipçisi

Steam, Riot ve Epic oyunlarına en son ne zaman yama geldiğini ve neyin değiştiğini gösteren bir Windows masaüstü uygulaması. İngilizce ve Türkçe.

[English README](README.md)

![Takip edilen oyunlar](docs/screenshots/games.png)

## Neler yapar

- Her oyun için son yama notunu gösteren bir kart; bakana kadar "Yeni" işareti.
- Yama notları ve diğer duyurular bir pencerede; güne göre bir akış.
- Bilgisayarında yüklü oyunları içe aktarır ve orada ne zaman güncellendiklerini gösterir.
- İstersen tepside kalır ve yeni yamaları bildirir.
- Kartları basılı tutup sürükleyerek kendi sıranı yap, oyun sabitle, uygulamaya göre süz.
- Temalar, vurgu renkleri, açılıp kapanabilen efektler, yedek alma ve geri yükleme.

## Bilgiler nereden geliyor

| Oyunlar | Yama notları | Yüklü oyunlar nereden okunuyor |
|---|---|---|
| Steam | geliştiricinin yama notu olarak etiketlediği duyurular | Steam'in uygulama dosyaları |
| League of Legends, VALORANT, Teamfight Tactics | Riot'un resmi haber sayfaları | Riot istemcisinin dosyaları |
| Epic | kendi kaynağı yok; oyun Steam'de de varsa oradaki notlar | Epic istemcisinin dosyaları |

Hesap veya API anahtarı gerekmez.

## Çalıştırma

Windows ve Node.js 22 veya üstü gerekir.

```
npm install
npm start       # kaynaktan çalıştır
npm test        # testler
npm run dist    # dist/ klasörüne taşınabilir .exe üret
```

Tek dosyalık sürüm yaklaşık 100 MB'tır ve imzalı değildir; ilk açılışta Windows SmartScreen uyarabilir.

## Verilerin

Oyunlar ve ayarlar `%APPDATA%\game-update-tracker\tracker-data.json` dosyasında durur. Uygulama telemetri göndermez; yalnız Steam ve Riot ile konuşur.

## Bilinen sınırlar

- Geliştiricisi yama notunu etiketlemeyen bir Steam oyununda güncellense bile not görünmez.
- Notu olmayan bir Epic oyununda tek güncelleme işareti yüklü sürümün değişmesidir. Epic desteği yalnız örnek dosyalarla denendi.
- Riot'un haber API'si yok: siteleri yenilenirse o kısım bozulur. Steam mağaza araması da resmi bir API değil.
- Yalnız Windows.

## Lisans

[MIT](LICENSE). Bu proje, bilgi okuduğu oyun ve şirketlerin hiçbiriyle bağlantılı değildir. Oyun ve şirket adları sahiplerine aittir.
