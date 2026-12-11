# Selma Demir blogu — cPanel PHP adaptörü

Bu adaptör PHP 8.1+ ve Apache `mod_rewrite` ile çalışır; veritabanı ya da üçüncü taraf PHP paketi kullanmaz. React arayüzü Vite ile derlenir; PHP, aynı alan adındaki `/api/blog/*` isteklerini karşılar. Kalıcı içerik `BLOG_DATA_DIR/data/{posts,events,messages,users,settings}.json` dosyalarında, yüklenen görseller `BLOG_DATA_DIR/uploads/` içinde tutulur. JSON dosya yapısı Node filesystem sağlayıcısıyla uyumludur.

## Kurulum

1. Alan adında HTTPS'i etkinleştirin ve HTTP'den HTTPS'e yönlendirmeyi açın. cPanel'de PHP 8.1+ seçin; `fileinfo`, `mod_rewrite` ve `.htaccess` kullanımını etkinleştirin. 3 MiB görsel yüklemeleri için `post_max_size` değerini en az `8M`, `memory_limit` değerini en az `64M` yapın. PHP adaptörü güvenli yönetici oturumu için HTTPS zorunlu tutar.
2. Kaynakta `pnpm build:static` çalıştırın. `dist/public/` içeriğini `public_html/` gibi belge köküne yükleyin. `php-cpanel/api.php` ile `php-cpanel/.htaccess` dosyalarını da belge köküne kopyalayın. Bu `.htaccess`, var olan dosyaları sunar, SPA yollarını `index.html`'e yönlendirir ve `/api/*` isteklerini `api.php` dosyasına aktarır.
3. Belge kökünün dışında, PHP tarafından yazılabilen kalıcı bir dizin oluşturun; örneğin `/home/CPANEL_KULLANICISI/selma-blog-data`. `public_html` altında bir yol kullanmayın.
4. Hosting'in PHP-FPM/uygulama ortam ayarlarında aşağıdaki değişkenleri tanımlayın. Parolaları `.htaccess` içine veya herkese açık belge köküne yazmayın:

   ```text
   BLOG_DATA_DIR=/home/CPANEL_KULLANICISI/selma-blog-data
   BLOG_BOOTSTRAP_USERNAME=selmademir
   BLOG_BOOTSTRAP_PASSWORD=benzersiz-ve-güçlü-bir-parola
   ```

   Bu uyarlama için `BLOG_SESSION_SECRET` gerekmez; PHP oturumu `Secure`, `HttpOnly`, `SameSite=Strict` çerezi kullanır ve HTTPS zorunludur. `BLOG_DATA_DIR` yoksa PHP uygulama onu güvenli biçimde oluşturmayı dener. İlk `/api/blog/auth/login` isteğinde kullanıcı listesi boşsa bootstrap hesabı hash'lenerek oluşturulur. Panel ilk girişte parola değişikliğini zorunlu kılar. Hesabın oluştuğunu gördükten sonra bootstrap ortam değişkenlerini hosting panelinden kaldırın.
5. `https://site-adresi/api/blog/site` adresinde JSON `{posts, events}` yanıtını doğrulayın; sonra `/moto` üzerinden giriş yapın. Apache, `/api/*` yollarını PHP'ye yönlendirmeli, diğer yolları statik React uygulamasına bırakmalıdır.

Düzenli yedek için `data/` dizinini ve `uploads/` dizinini birlikte, belge kökü dışında güvenli bir yere kopyalayın. JSON güncellemeleri sunucu tarafı dosya kilidi ve geçici dosyadan atomik yenileme kullanır.

## Aynı origin API sözleşmesi

Adaptör, React arayüzünün beklediği `/api/blog/*` yollarını kabul eder; eski kısa `/api/*` yolları da geriye dönük desteklenir. JSON alan adları Node uygulamasıyla aynıdır. Oturum gerektiren `/api/blog/admin/*` yolları yalnızca oturum açmış yöneticiye açıktır.

| Yöntem ve yol | İşlev |
| --- | --- |
| `GET /api/blog/site` | Yayımlanmış yazılar ve gelecek etkinlikler. |
| `GET /api/blog/posts`, `GET /api/blog/posts/:slug` | Yazı arşivi ve tek yazı. |
| `GET /api/blog/events`, `GET /api/blog/events/:slug` | Etkinlik arşivi ve tek etkinlik. |
| `POST /api/blog/contact` | Mesajı önce kalıcı gelen kutusuna yazar; Web3Forms ayarı varsa sunucudan iletir. `website` honeypot alanı kabul edilir. |
| `POST /api/blog/auth/login`, `GET /api/blog/auth/me`, `POST /api/blog/auth/logout` | Oturum açma, mevcut kullanıcı, çıkış. |
| `GET/POST /api/blog/admin/posts`, `GET/PUT/DELETE /api/blog/admin/posts/:id` | Yazı yönetimi. |
| `GET/POST /api/blog/admin/events`, `GET/PUT/DELETE /api/blog/admin/events/:id` | Etkinlik yönetimi. |
| `GET /api/blog/admin/messages`, `GET/PATCH /api/blog/admin/messages/:id` | Gelen kutusu ve okundu durumu. |
| `GET/POST /api/blog/admin/upload` | Medya listesi ve JSON upload: `filename`, `mimeType`, `base64`, `purpose`. JPEG, PNG ve WebP; üst sınır 3 MiB. |
| `GET/POST /api/blog/admin/settings` | Web3Forms anahtarını kaydetme; GET yalnızca `web3FormsConfigured` durumunu döndürür. |
| `GET/POST /api/blog/admin/users`, `PUT/DELETE /api/blog/admin/users/:id` | Yönetici hesabı ve parola işlemleri. |
| `GET /api/blog/media/:filename` | Yüklenmiş görseli güvenli biçimde sunar. |
| `GET /api/blog/storage` | `{ "mode": "filesystem", "runtime": "server" }`. |

Parola, API yanıtlarında veya kullanıcı listesinde bulunmaz. Yeni kullanıcılar ilk girişte parolayı değiştirmek zorundadır. Web3Forms erişim anahtarı `/api/blog/admin/settings` ile sunucu tarafında saklanır; API anahtarın değerini geri göndermez.

## Vercel'den cPanel'e taşıma

Vercel Node uygulaması içerikleri özel GitHub deposunun `site-data` dalındaki `data/*.json` ve `uploads/*` yollarında tutar. Bu ağacın içeriğini güvenli biçimde indirip cPanel'deki `BLOG_DATA_DIR` köküne kopyalayınca dosyalar aynı yapıda okunabilir. cPanel kendi dosya deposunu kullanır; iki ortam arasında otomatik senkronizasyon yoktur.

**Yönetici parolası istisnası:** Node uygulaması parolaları scrypt, PHP ise PHP `password_hash()` biçiminde saklar; hash'ler uygulamalar arasında doğrudan doğrulanamaz. Taşırken `data/users.json` dosyasını yedekleyin ve PHP'ye ilk istek gelmeden önce boş bir `users.json` oluşturun (veya mevcut kullanıcıları ayrı kaydedin), sonra cPanel ortamına yeni `BLOG_BOOTSTRAP_USERNAME` / `BLOG_BOOTSTRAP_PASSWORD` değerleri girin. PHP yeni bootstrap hesabını oluşturur ve ilk girişte parolanın değiştirilmesini ister. Yazı, etkinlik, mesaj ve upload dosyaları değişmeden taşınabilir.

Vercel'de PHP çalışma zamanı kullanmayın; orada Node/Express ve GitHub JSON depolama yolu amaçlanmıştır. PHP adaptörü cPanel'deki gelecekteki hosting seçeneğidir.
