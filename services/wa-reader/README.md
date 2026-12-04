# StudioDesk WhatsApp okuyucu (wa-reader)

Sınıf WhatsApp gruplarındaki **anketleri ve oyları** okuyup StudioDesk'e aktaran, **salt okunur** küçük bir Node servisi.
[Baileys](https://github.com/WhiskeySockets/Baileys) (sürüm `7.0.1`, sabitlenmiş) ile bir WhatsApp hesabına "bağlı cihaz" olarak bağlanır.

- **Asla mesaj göndermez.** Mesaj, tepki, okundu bilgisi, "çevrimiçi" durumu yok. Kodda gönderme çağrısı bulunmaz.
- **Sadece grupları okur.** Özel sohbetler okunmaz, StudioDesk'e gitmez.
- Gönderdiği olaylar: bağlantı durumu (QR dahil), grup listesi ve üyeleri, yeni anketler, anket oyları.

> Bu servis resmî olmayan bir istemcidir; WhatsApp kullanım koşullarına aykırıdır ve bağlanan hesap kapatılabilir.
> Bu yüzden okulun numarasıyla değil, **riski göze alınan kişisel bir hesapla** bağlanın. Okuma tek başına düşük risklidir;
> hesap kapatmaların büyük kısmı toplu/tekrarlı gönderim, izinsiz kişilere mesaj ve şikâyetlerden kaynaklanır.

## Kurulum

1. StudioDesk → **WhatsApp** sayfasında **Bağlantı oluştur**'a basın, gösterilen token'ı kopyalayın (bir kez gösterilir).
2. Bu klasörde:

   ```bash
   cp .env.example .env      # STUDIODESK_URL ve WA_READER_TOKEN'ı doldurun
   npm ci
   npm start
   ```

3. QR kodu StudioDesk'teki WhatsApp sayfasında (ve terminalde) görünür. Telefonda **WhatsApp → Bağlı cihazlar → Cihaz bağla** ile okutun.
4. Bağlanınca gruplar StudioDesk'e gelir. Her grubu ilgili sınıfla eşleştirin.

Node 20 veya üstü gerekir. Docker ile:

```bash
docker build -t studiodesk-wa-reader .
docker run -d --restart unless-stopped --name wa-reader \
  -e STUDIODESK_URL=https://studiodesk.sfdyazilim.com -e WA_READER_TOKEN=... \
  -v wa-reader-data:/data studiodesk-wa-reader
```

## Nerede çalıştırmalı?

Sürekli açık kalması gerekir (Vercel gibi sunucusuz ortamlarda **çalışmaz**). Küçük bir VPS, Railway/Fly.io ya da evde sürekli açık bir bilgisayar yeterli.
Servis kısa süre kapalı kalırsa WhatsApp bekleyen mesajları bağlanınca iletir. Uzun kesintilerde oylar kaybolabilir;
telefon 14 günden uzun çevrimdışı kalırsa da cihaz bağlantısı düşer.

## Veriler

`DATA_DIR` (varsayılan `./data`):

- `auth/` — WhatsApp oturumu. **Şifre gibidir**: yedekleyin, kimseyle paylaşmayın, git'e koymayın.
- `polls/` — anket mesajları. Oylar şifreli gelir; çözmek için anketin kendisi gerekir. 45 günden eski olanlar silinir.

Servis bağlandıktan **sonra** açılan anketlerin oyları okunabilir. Daha önce açılmış anketler okunamaz.

## Telefon numarası mı, gizli kimlik mi?

WhatsApp bazı grup üyelerini telefon numarası yerine gizli bir kimlikle (LID) gösterir. Numarası bilinen kişiler StudioDesk'te
öğrencilerle otomatik eşleşir; yalnızca LID'i olanları WhatsApp sayfasından elle eşleştirin (bir kez yeterli).

## Sorun giderme

- **401 / token rejected** — StudioDesk'te token yenilendi. Yeni token'ı `.env`'ye yazın.
- **logged out** — Telefondan cihaz bağlantısı kaldırıldı. `data/auth` klasörünü silip yeniden başlatın, QR'ı tekrar okutun.
- **could not decrypt a poll vote** — Anket servis kapalıyken açılmış olabilir.

## Güncelleme

Baileys sürümü bilinçli olarak sabitlendi (`7.0.1`). WhatsApp protokolü değişip bağlantı bozulursa sürümü
[resmî depo](https://github.com/WhiskeySockets/Baileys/releases) notlarına bakarak yükseltin. npm'de benzer adlı sahte paketler
(ör. oturum çalan "lotusbail") bulunduğundan **yalnızca `baileys` paketini** kullanın.
