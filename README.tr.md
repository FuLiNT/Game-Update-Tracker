# Oyun Güncelleme Takipçisi

Farklı oyun uygulamalarındaki oyunlarına en son ne zaman yama geldiğini ve neyin değiştiğini gösteren bir Windows masaüstü uygulaması. İngilizce ve Türkçe.

[English README](README.md)

![Takip edilen oyunlar](docs/screenshots/games.png)

## Neler yapar

- Her oyun için son yama notunu gösteren bir kart; bakana kadar "Yeni" işareti.
- Yama notları ve diğer duyurular bir pencerede; güne göre bir akış.
- Bilgisayarında yüklü oyunları içe aktarır ve orada ne zaman güncellendiklerini gösterir.
- İstersen tepside kalır ve yeni yamaları bildirir.
- Kartları basılı tutup sürükleyerek kendi sıranı yap, oyun sabitle veya sessize al, uygulamaya göre süz.
- Haftalık yama grafiği, istatistikler ve komut paleti (Ctrl+K). Kısayollar için ? tuşu.
- Izgara, liste veya büyük kart düzeni, son yama afişi ve her biri ayrı açılıp kapanan efektler.
- Yüklü Steam ve Epic oyunlarını başlatma; kaldırmayı geri alma.
- Steam istek listeni ekle, kayıtlı yama notlarında ara, bir oyunun notlarının nereden geleceğini seç.
- Oyun bazında yalnız büyük güncellemeleri bildirt veya tek tek uyarı yerine haftalık özet al.
- Temalar, vurgu renkleri, açılıp kapanabilen efektler, yedek alma ve geri yükleme.

## Bilgiler nereden geliyor

| Oyunlar | Yama notları | Yüklü oyunlar nereden okunuyor |
|---|---|---|
| Steam | yama notu etiketli duyurular; yoksa ya da eskiyse başlığı güncelleme olanlar | Steam'in uygulama dosyaları |
| League of Legends, VALORANT, Teamfight Tactics | Riot'un haber sayfaları | Riot istemcisinin dosyaları |
| World of Warcraft, Overwatch, Diablo IV, Hearthstone, StarCraft II | Blizzard'ın haberleri | Windows'un yüklü programlar listesi |
| Minecraft: Java Edition | Mojang başlatıcısının akışı (tam sürümler) | `.minecraft` klasörü |
| GOG | her oyunun değişiklik günlüğü | kayıt defteri |
| itch.io (ada göre arama veya oyun sayfası linki) | oyunun devlog yazıları | itch uygulamasının varsayılan kurulum klasörü |
| Epic, EA app, Ubisoft Connect, Rockstar, Xbox | kendi kaynakları yok; aynı adlı Steam oyununun notları | her uygulamanın klasörleri veya kayıt defteri |
| Diğer her şey | arama kutusuna yapıştırdığın RSS veya Atom adresi | |

Steam'de karşılığı olmayan Xbox oyunlarında Xbox Wire yazıları duyuru olarak görünür. Hesap veya API anahtarı gerekmez.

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

Oyunlar ve ayarlar `%APPDATA%\game-update-tracker\tracker-data.json` dosyasında durur. Uygulama telemetri göndermez; yalnız yukarıdaki siteler ve eklediğin akışlarla konuşur.

## Bilinen sınırlar

- "Büyük güncelleme" mi "küçük düzeltme" mi olduğu yalnız başlığa bakılarak belirlenir; yanılabilir.
- İstek listesi herkese açık olmalıdır ve 50'şer oyun eklenir.
- Etiketli yama notu olmayan oyunlarda başlığa göre seçim yanlış çıkabilir. Ayarlar'dan kapatılabilir.
- Notu olmayan Epic ve Xbox oyunlarında tek işaret yüklü sürümün değişmesidir; Steam'de karşılığı olmayan EA, Ubisoft ve Rockstar oyunlarında bir şey görünmez.
- Epic, GOG, EA, Ubisoft, Rockstar, Xbox ve Battle.net yüklü oyun tespiti yalnız örnek dosyalarla denendi.
- Başlığında tarih olmayan GOG değişiklik günlüğü kaydı atlanır.
- Devlog'u olmayan itch.io oyunlarında not görünmez; itch uygulamasının varsayılan klasörü dışına kurulan oyunlar bulunmaz.
- Riot, Blizzard ile Steam, GOG ve itch.io aramalarının resmi açık API'si yok; orada yapılacak bir yenileme o kısımları bozar.
- Yalnız Windows.

## Lisans

[MIT](LICENSE). Bu proje, bilgi okuduğu oyun ve şirketlerin hiçbiriyle bağlantılı değildir. Oyun ve şirket adları sahiplerine aittir.
