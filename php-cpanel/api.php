<?php
declare(strict_types=1);

/* Selma Demir blog cPanel adapter. PHP 8.1+, no database or third-party packages. */

final class ApiError extends RuntimeException
{
    public int $status;
    public string $codeName;

    public function __construct(int $status, string $codeName)
    {
        parent::__construct($codeName);
        $this->status = $status;
        $this->codeName = $codeName;
    }
}

function json_response(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function fail(int $status, string $code): never
{
    throw new ApiError($status, $code);
}

function environment_value(string $name): ?string
{
    $value = getenv($name);
    return $value === false || trim($value) === '' ? null : $value;
}

function storage_root(): string
{
    static $root = null;
    if ($root !== null) {
        return $root;
    }

    $configured = environment_value('BLOG_DATA_DIR');
    if ($configured === null || $configured[0] !== DIRECTORY_SEPARATOR) {
        fail(503, 'storage_not_configured');
    }
    $documentRoot = isset($_SERVER['DOCUMENT_ROOT']) ? realpath((string) $_SERVER['DOCUMENT_ROOT']) : false;
    if ($documentRoot === false) {
        fail(503, 'document_root_unavailable');
    }
    $documentRoot = rtrim($documentRoot, DIRECTORY_SEPARATOR);
    $candidate = rtrim($configured, DIRECTORY_SEPARATOR);
    if ($candidate === '' || $candidate === DIRECTORY_SEPARATOR || $candidate === $documentRoot || str_starts_with($candidate . DIRECTORY_SEPARATOR, $documentRoot . DIRECTORY_SEPARATOR)) {
        fail(503, 'storage_must_be_outside_document_root');
    }
    if (!is_dir($candidate) && !@mkdir($candidate, 0750, true) && !is_dir($candidate)) {
        fail(503, 'storage_unavailable');
    }
    $real = realpath($candidate);
    if ($real === false) {
        fail(503, 'storage_unavailable');
    }
    $real = rtrim($real, DIRECTORY_SEPARATOR);
    if ($real === '' || $real === $documentRoot || str_starts_with($real . DIRECTORY_SEPARATOR, $documentRoot . DIRECTORY_SEPARATOR)) {
        fail(503, 'storage_must_be_outside_document_root');
    }
    $uploads = $real . DIRECTORY_SEPARATOR . 'uploads';
    if (!is_dir($uploads) && !@mkdir($uploads, 0750, true) && !is_dir($uploads)) {
        fail(503, 'storage_unavailable');
    }
    $root = $real;
    return $root;
}

function empty_store(): array
{
    return [
        'posts' => [],
        'events' => [],
        'messages' => [],
        'users' => [],
        'settings' => ['web3FormsKey' => ''],
    ];
}

function load_store(string $root): array
{
    $data = null;
    $directory = $root . DIRECTORY_SEPARATOR . 'data';
    $hasSplit = false;
    foreach (['posts', 'events', 'messages', 'users', 'settings'] as $name) {
        if (is_file($directory . DIRECTORY_SEPARATOR . $name . '.json')) { $hasSplit = true; break; }
    }
    if ($hasSplit) {
        $data = empty_store();
        foreach (array_keys($data) as $name) {
            $path = $directory . DIRECTORY_SEPARATOR . $name . '.json';
            if (!is_file($path)) continue;
            $raw = @file_get_contents($path);
            $decoded = $raw === false ? null : json_decode($raw, true);
            if (!is_array($decoded)) fail(500, 'data_store_invalid');
            $data[$name] = $decoded;
        }
    } else {
        $path = $root . DIRECTORY_SEPARATOR . 'data.json';
        if (!is_file($path)) return empty_store();
        $raw = @file_get_contents($path);
        $data = $raw === false ? null : json_decode($raw, true);
    }
    if (!is_array($data)) {
        fail(500, 'data_store_invalid');
    }
    $base = empty_store();
    foreach ($base as $key => $default) {
        if (!isset($data[$key]) || !is_array($data[$key])) {
            $data[$key] = $default;
        }
    }
    if (!isset($data['settings']['web3FormsKey']) || !is_string($data['settings']['web3FormsKey'])) {
        $data['settings']['web3FormsKey'] = '';
    }
    return $data;
}

function write_store(string $root, array $data): void
{
    $directory = $root . DIRECTORY_SEPARATOR . 'data';
    if (!is_dir($directory) && !@mkdir($directory, 0750, true) && !is_dir($directory)) fail(500, 'storage_write_failed');
    foreach (['posts', 'events', 'messages', 'users', 'settings'] as $name) {
        $target = $directory . DIRECTORY_SEPARATOR . $name . '.json';
        $temporary = $directory . DIRECTORY_SEPARATOR . '.' . $name . '-' . bin2hex(random_bytes(8)) . '.tmp';
        $encoded = json_encode($data[$name] ?? empty_store()[$name], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR);
        if (@file_put_contents($temporary, $encoded . "\n", LOCK_EX) === false) { @unlink($temporary); fail(500, 'storage_write_failed'); }
        @chmod($temporary, 0640);
        if (!@rename($temporary, $target)) { @unlink($temporary); fail(500, 'storage_write_failed'); }
    }
    @unlink($root . DIRECTORY_SEPARATOR . 'data.json');
}

function store_transaction(callable $callback): mixed
{
    $root = storage_root();
    $lock = @fopen($root . DIRECTORY_SEPARATOR . '.data.lock', 'c');
    if ($lock === false) {
        fail(500, 'storage_lock_failed');
    }
    try {
        if (!flock($lock, LOCK_EX)) {
            fail(500, 'storage_lock_failed');
        }
        $data = load_store($root);
        $result = $callback($data);
        write_store($root, $data);
        flock($lock, LOCK_UN);
        return $result;
    } finally {
        fclose($lock);
    }
}

function store_read(callable $callback): mixed
{
    $root = storage_root();
    $lock = @fopen($root . DIRECTORY_SEPARATOR . '.data.lock', 'c');
    if ($lock === false) {
        fail(500, 'storage_lock_failed');
    }
    try {
        if (!flock($lock, LOCK_SH)) {
            fail(500, 'storage_lock_failed');
        }
        return $callback(load_store($root));
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function random_id(): string
{
    return bin2hex(random_bytes(16));
}

function now_iso(): string
{
    return gmdate('Y-m-d\\TH:i:s\\Z');
}

function text_length(string $value): int
{
    if (function_exists('mb_strlen')) {
        return mb_strlen($value, 'UTF-8');
    }
    $count = preg_match_all('/./us', $value);
    return $count === false ? strlen($value) : $count;
}

function valid_text(mixed $value, string $field, int $max, bool $required = true): string
{
    if (!is_string($value)) {
        if (!$required && ($value === null || $value === '')) {
            return '';
        }
        fail(422, 'invalid_' . $field);
    }
    $value = trim($value);
    if (($required && $value === '') || text_length($value) > $max) {
        fail(422, 'invalid_' . $field);
    }
    return $value;
}

function valid_boolean(mixed $value, string $field): bool
{
    if (!is_bool($value)) {
        fail(422, 'invalid_' . $field);
    }
    return $value;
}

function valid_date(mixed $value, string $field): string
{
    if (!is_string($value) || trim($value) === '' || strlen($value) > 40) {
        fail(422, 'invalid_' . $field);
    }
    try {
        $parsed = new DateTimeImmutable($value);
    } catch (Throwable) {
        fail(422, 'invalid_' . $field);
    }
    return $parsed->format(DateTimeInterface::ATOM);
}

function valid_slug(mixed $value): string
{
    $slug = valid_text($value, 'slug', 180);
    if (!preg_match('/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u', $slug)) {
        fail(422, 'invalid_slug');
    }
    return $slug;
}

function slug_from_title(string $title): string
{
    $title = strtr($title, ['Ç' => 'c', 'Ğ' => 'g', 'İ' => 'i', 'I' => 'i', 'Ö' => 'o', 'Ş' => 's', 'Ü' => 'u', 'ç' => 'c', 'ğ' => 'g', 'ı' => 'i', 'ö' => 'o', 'ş' => 's', 'ü' => 'u']);
    $title = function_exists('mb_strtolower') ? mb_strtolower($title, 'UTF-8') : strtolower($title);
    if (function_exists('iconv')) {
        $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $title);
        if (is_string($ascii)) $title = $ascii;
    }
    $slug = strtolower((string) preg_replace('/[^a-z0-9]+/', '-', $title));
    $slug = trim($slug, '-');
    if ($slug === '') fail(422, 'invalid_slug');
    return substr($slug, 0, 180);
}

function read_json_body(int $maxBytes = 300000): array
{
    $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($length > $maxBytes) {
        fail(413, 'request_too_large');
    }
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > $maxBytes) {
        fail(413, 'request_too_large');
    }
    $body = json_decode($raw === '' ? '{}' : $raw, true);
    if (!is_array($body) || json_last_error() !== JSON_ERROR_NONE) {
        fail(400, 'invalid_json');
    }
    return $body;
}

function ensure_allowed_keys(array $body, array $allowed): void
{
    foreach (array_keys($body) as $key) {
        if (!is_string($key) || !in_array($key, $allowed, true)) {
            fail(422, 'unexpected_field');
        }
    }
}

function sanitized_user(array $user): array
{
    return [
        'id' => (string) ($user['id'] ?? ''),
        'username' => (string) ($user['username'] ?? ''),
        'role' => (string) ($user['role'] ?? 'admin'),
        'mustChangePassword' => (bool) ($user['mustChangePassword'] ?? false),
    ];
}

function bootstrap_admin(): void
{
    $username = environment_value('BLOG_BOOTSTRAP_USERNAME');
    $password = environment_value('BLOG_BOOTSTRAP_PASSWORD');
    store_transaction(static function (array &$data) use ($username, $password): void {
        if ($data['users'] !== [] || $username === null || $password === null) {
            return;
        }
        if (text_length($username) < 3 || text_length($username) > 64 || strlen($password) < 8) {
            error_log('Selma blog: bootstrap environment credentials do not satisfy minimum requirements.');
            return;
        }
        $data['users'][] = [
            'id' => random_id(),
            'username' => $username,
            'role' => 'admin',
            'passwordHash' => password_hash($password, PASSWORD_DEFAULT),
            'mustChangePassword' => true,
        ];
    });
}

function current_user(): ?array
{
    $userId = $_SESSION['user_id'] ?? null;
    if (!is_string($userId) || $userId === '') {
        return null;
    }
    return store_read(static function (array $data) use ($userId): ?array {
        foreach ($data['users'] as $user) {
            if (($user['id'] ?? null) === $userId) {
                return $user;
            }
        }
        return null;
    });
}

function require_admin(): array
{
    $user = current_user();
    if ($user === null || ($user['role'] ?? '') !== 'admin') {
        fail(401, 'unauthorized');
    }
    return $user;
}

function request_method(): string
{
    return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
}

function request_is_https(): bool
{
    return !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
}

function clear_session(): void
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', ['expires' => time() - 42000, 'path' => '/', 'domain' => $params['domain'], 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
    }
    session_destroy();
}

function enforce_login_rate_limit(): void
{
    $key = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    $now = time();
    $limits = is_array($_SESSION['_login_limits'] ?? null) ? $_SESSION['_login_limits'] : [];
    $entry = is_array($limits[$key] ?? null) ? $limits[$key] : ['count' => 0, 'resetAt' => 0];
    if ((int) ($entry['resetAt'] ?? 0) <= $now) $entry = ['count' => 0, 'resetAt' => $now + 900];
    if ((int) $entry['count'] >= 8) fail(429, 'rate_limited');
    $entry['count'] = (int) $entry['count'] + 1;
    $limits[$key] = $entry;
    $_SESSION['_login_limits'] = $limits;
}

function clear_login_rate_limit(): void
{
    $key = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    if (isset($_SESSION['_login_limits'][$key])) unset($_SESSION['_login_limits'][$key]);
}

function check_same_origin(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
    if (is_string($origin) && $origin !== '') {
        $parts = parse_url($origin);
        $host = strtolower((string) ($parts['host'] ?? ''));
        $requestHost = strtolower((string) preg_replace('/:\\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? '')));
        $originPort = isset($parts['port']) ? (int) $parts['port'] : null;
        $requestPort = isset($_SERVER['SERVER_PORT']) ? (int) $_SERVER['SERVER_PORT'] : null;
        $originScheme = strtolower((string) ($parts['scheme'] ?? ''));
        $requestScheme = request_is_https() ? 'https' : 'http';
        if ($host !== $requestHost || $originScheme !== $requestScheme || ($originPort !== null && $requestPort !== null && $originPort !== $requestPort)) {
            fail(403, 'cross_origin_request');
        }
    } elseif (strtolower((string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '')) === 'cross-site') {
        fail(403, 'cross_origin_request');
    }
}

function slug_exists(array $items, string $slug, ?string $exceptId = null): bool
{
    foreach ($items as $item) {
        if (($item['slug'] ?? null) === $slug && ($item['id'] ?? null) !== $exceptId) {
            return true;
        }
    }
    return false;
}

function post_payload(array $body, ?array $old = null): array
{
    $allowed = ['title', 'slug', 'summary', 'content', 'coverImage', 'category', 'date', 'readingTime', 'published'];
    ensure_allowed_keys($body, $allowed);
    $value = $old ?? [];
    foreach (['title', 'content'] as $required) {
        if ($old === null && !array_key_exists($required, $body)) {
            fail(422, 'missing_' . $required);
        }
    }
    if (array_key_exists('title', $body)) $value['title'] = valid_text($body['title'], 'title', 200);
    if (array_key_exists('slug', $body)) {
        $slug = is_string($body['slug']) ? trim($body['slug']) : '';
        $value['slug'] = $slug === '' ? slug_from_title((string) ($value['title'] ?? '')) : valid_slug($slug);
    } elseif ($old === null) {
        $value['slug'] = slug_from_title((string) ($value['title'] ?? ''));
    }
    if (array_key_exists('summary', $body)) $value['summary'] = valid_text($body['summary'], 'summary', 2000, false);
    if (array_key_exists('content', $body)) $value['content'] = valid_text($body['content'], 'content', 80000);
    if (array_key_exists('coverImage', $body)) $value['coverImage'] = valid_text($body['coverImage'], 'coverImage', 500, false);
    if (array_key_exists('category', $body)) $value['category'] = valid_text($body['category'], 'category', 100, false);
    if (array_key_exists('date', $body)) $value['date'] = valid_date($body['date'], 'date');
    if (array_key_exists('readingTime', $body)) {
        if (!is_int($body['readingTime']) && !(is_string($body['readingTime']) && ctype_digit($body['readingTime']))) fail(422, 'invalid_readingTime');
        $readingTime = (int) $body['readingTime'];
        if ($readingTime < 1 || $readingTime > 60) fail(422, 'invalid_readingTime');
        $value['readingTime'] = $readingTime;
    }
    if (array_key_exists('published', $body)) $value['published'] = valid_boolean($body['published'], 'published');
    $value += ['summary' => '', 'coverImage' => '', 'category' => '', 'date' => now_iso(), 'readingTime' => 1, 'published' => false];
    return $value;
}

function event_payload(array $body, ?array $old = null): array
{
    $allowed = ['title', 'slug', 'date', 'venue', 'description', 'published'];
    ensure_allowed_keys($body, $allowed);
    $value = $old ?? [];
    foreach (['title', 'date', 'description'] as $required) {
        if ($old === null && !array_key_exists($required, $body)) fail(422, 'missing_' . $required);
    }
    if (array_key_exists('title', $body)) $value['title'] = valid_text($body['title'], 'title', 200);
    if (array_key_exists('slug', $body)) {
        $slug = is_string($body['slug']) ? trim($body['slug']) : '';
        $value['slug'] = $slug === '' ? slug_from_title((string) ($value['title'] ?? '')) : valid_slug($slug);
    } elseif ($old === null) {
        $value['slug'] = slug_from_title((string) ($value['title'] ?? ''));
    }
    if (array_key_exists('date', $body)) $value['date'] = valid_date($body['date'], 'date');
    if (array_key_exists('venue', $body)) $value['venue'] = valid_text($body['venue'], 'venue', 300, false);
    if (array_key_exists('description', $body)) $value['description'] = valid_text($body['description'], 'description', 12000);
    if (array_key_exists('published', $body)) $value['published'] = valid_boolean($body['published'], 'published');
    $value += ['venue' => '', 'description' => '', 'published' => false];
    return $value;
}

function public_posts(array $items): array
{
    $items = array_values(array_filter($items, static fn(array $item): bool => ($item['published'] ?? false) === true));
    usort($items, static fn(array $a, array $b): int => strcmp((string) ($b['date'] ?? ''), (string) ($a['date'] ?? '')));
    return $items;
}

function published_events(array $items): array
{
    $items = array_values(array_filter($items, static fn(array $item): bool => ($item['published'] ?? false) === true));
    usort($items, static fn(array $a, array $b): int => strcmp((string) ($a['date'] ?? ''), (string) ($b['date'] ?? '')));
    return $items;
}

function public_events(array $items): array
{
    $today = gmdate('Y-m-d');
    $items = array_values(array_filter($items, static function (array $item) use ($today): bool {
        return ($item['published'] ?? false) === true && substr((string) ($item['date'] ?? ''), 0, 10) >= $today;
    }));
    usort($items, static fn(array $a, array $b): int => strcmp((string) ($a['date'] ?? ''), (string) ($b['date'] ?? '')));
    return $items;
}

function find_by_slug(array $items, string $slug): ?array
{
    foreach ($items as $item) {
        if (($item['slug'] ?? null) === $slug) return $item;
    }
    return null;
}

function safe_segment(string $segment): string
{
    $decoded = rawurldecode($segment);
    if ($decoded === '' || str_contains($decoded, '/') || str_contains($decoded, '\\') || $decoded === '.' || $decoded === '..' || str_contains($decoded, "\0")) {
        fail(404, 'not_found');
    }
    return $decoded;
}

function serve_media(string $filename): never
{
    if (!preg_match('/^[a-zA-Z0-9._-]{1,120}\\.(?:jpg|png|webp)$/', $filename)) fail(404, 'not_found');
    $path = storage_root() . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . $filename;
    if (!is_file($path) || is_link($path)) fail(404, 'not_found');
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($path);
    $types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!is_string($mime) || !isset($types[$mime]) || $types[$mime] !== strtolower(pathinfo($filename, PATHINFO_EXTENSION))) fail(404, 'not_found');
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . (string) filesize($path));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: public, max-age=31536000, immutable');
    readfile($path);
    exit;
}

function upload_image(): array
{
    $body = read_json_body(4250000);
    ensure_allowed_keys($body, ['filename', 'mimeType', 'base64', 'purpose']);
    $mime = $body['mimeType'] ?? '';
    $types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!is_string($mime) || !isset($types[$mime]) || !is_string($body['base64'] ?? null)) fail(422, 'unsupported_image_type');
    $bytes = base64_decode((string) preg_replace('/^data:[^;]+;base64,/', '', $body['base64']), true);
    if (!is_string($bytes) || strlen($bytes) < 1 || strlen($bytes) > 3 * 1024 * 1024) fail(413, 'image_too_large');
    $temporary = tempnam(sys_get_temp_dir(), 'selma-image-');
    if ($temporary === false || file_put_contents($temporary, $bytes, LOCK_EX) === false) fail(500, 'upload_write_failed');
    $actualMime = (new finfo(FILEINFO_MIME_TYPE))->file($temporary);
    $image = @getimagesize($temporary);
    if ($actualMime !== $mime || !is_array($image) || ($image['mime'] ?? '') !== $mime) { @unlink($temporary); fail(422, 'invalid_image'); }
    $finalExtension = $types[$mime];
    $filename = bin2hex(random_bytes(16)) . '.' . $finalExtension;
    $destination = storage_root() . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . $filename;
    if (!rename($temporary, $destination)) { @unlink($temporary); fail(500, 'upload_write_failed'); }
    @chmod($destination, 0640);
    return ['filename' => $filename, 'url' => '/api/blog/media/' . $filename, 'mimeType' => $mime, 'size' => strlen($bytes)];
}

function media_list(): array
{
    $directory = storage_root() . DIRECTORY_SEPARATOR . 'uploads';
    $result = [];
    foreach (new DirectoryIterator($directory) as $entry) {
        if (!$entry->isFile() || $entry->isLink() || !preg_match('/^[a-zA-Z0-9._-]{1,120}\\.(?:jpg|png|webp)$/', $entry->getFilename())) continue;
        $name = $entry->getFilename();
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($entry->getPathname());
        if (!is_string($mime) || !str_starts_with($mime, 'image/')) continue;
        $result[] = ['filename' => $name, 'url' => '/api/blog/media/' . $name, 'mimeType' => $mime, 'size' => $entry->getSize()];
    }
    usort($result, static fn(array $a, array $b): int => strcmp($b['filename'], $a['filename']));
    return $result;
}

function forward_contact(array $message, string $accessKey): bool
{
    if ($accessKey === '' || !filter_var($message['email'], FILTER_VALIDATE_EMAIL)) return false;
    $payload = json_encode([
        'access_key' => $accessKey,
        'name' => $message['name'],
        'email' => $message['email'],
        'subject' => $message['subject'],
        'message' => $message['message'],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($payload === false) return false;
    $context = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/json\r\nAccept: application/json\r\n",
        'content' => $payload,
        'timeout' => 5,
        'ignore_errors' => true,
    ]]);
    try {
        $response = @file_get_contents('https://api.web3forms.com/submit', false, $context);
        $decoded = is_string($response) ? json_decode($response, true) : null;
        return is_array($decoded) && ($decoded['success'] ?? false) === true;
    } catch (Throwable $ignored) {
        // The locally stored message remains available to the administrator.
        return false;
    }
}

function route_request(): never
{
    check_same_origin();
    $path = parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
    if (!is_string($path)) fail(404, 'not_found');
    $path = '/' . trim($path, '/');
    if ($path === '/') $path = '/';
    if ($path === '/api/blog' || str_starts_with($path, '/api/blog/')) $path = '/api' . substr($path, 9);
    $method = request_method();

    if (preg_match('#^/api/media/([^/]+)$#', $path, $match)) {
        if ($method !== 'GET') fail(405, 'method_not_allowed');
        serve_media(safe_segment($match[1]));
    }

    if ($path === '/api/auth/login' && $method === 'POST') {
        $body = read_json_body(4096);
        ensure_allowed_keys($body, ['username', 'password']);
        enforce_login_rate_limit();
        $username = valid_text($body['username'] ?? null, 'username', 64);
        if (!isset($body['password']) || !is_string($body['password']) || strlen($body['password']) > 4096) fail(422, 'invalid_password');
        $user = store_read(static function (array $data) use ($username): ?array {
            foreach ($data['users'] as $candidate) {
                if (is_string($candidate['username'] ?? null) && hash_equals($candidate['username'], $username)) return $candidate;
            }
            return null;
        });
        if ($user === null || !isset($user['passwordHash']) || !password_verify($body['password'], (string) $user['passwordHash'])) fail(401, 'invalid_credentials');
        clear_login_rate_limit();
        session_regenerate_id(true);
        $_SESSION['user_id'] = (string) $user['id'];
        json_response(['user' => sanitized_user($user)]);
    }
    if ($path === '/api/auth/me' && $method === 'GET') {
        $user = current_user();
        json_response(['user' => $user === null ? null : sanitized_user($user)]);
    }
    if ($path === '/api/auth/logout' && $method === 'POST') {
        clear_session();
        json_response(['ok' => true]);
    }
    if ($path === '/api/contact' && $method === 'POST') {
        $body = read_json_body(20000);
        ensure_allowed_keys($body, ['name', 'email', 'subject', 'message', 'website']);
        if (valid_text($body['website'] ?? '', 'website', 200, false) !== '') json_response(['ok' => true]);
        $name = valid_text($body['name'] ?? null, 'name', 120);
        $email = valid_text($body['email'] ?? null, 'email', 254);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail(422, 'invalid_email');
        $subject = valid_text($body['subject'] ?? null, 'subject', 200);
        $messageText = valid_text($body['message'] ?? null, 'message', 10000);
        $message = ['id' => random_id(), 'name' => $name, 'email' => $email, 'subject' => $subject, 'message' => $messageText, 'createdAt' => now_iso(), 'read' => false];
        $key = store_transaction(static function (array &$data) use ($message): string {
            $data['messages'][] = $message;
            return (string) ($data['settings']['web3FormsKey'] ?? '');
        });
        $forwarded = forward_contact($message, $key);
        json_response(['ok' => true, 'web3Forms' => $forwarded, 'message' => 'Mesajınız alındı.'], 201);
    }

    if ($path === '/api/storage' && $method === 'GET') json_response(['mode' => 'filesystem', 'runtime' => 'server']);

    if ($path === '/api/site' && $method === 'GET') {
        $site = store_read(static fn(array $data): array => ['posts' => public_posts($data['posts']), 'events' => public_events($data['events'])]);
        json_response($site);
    }
    if ($path === '/api/posts' && $method === 'GET') json_response(store_read(static fn(array $data): array => public_posts($data['posts'])));
    if (preg_match('#^/api/posts/([^/]+)$#', $path, $match) && $method === 'GET') {
        $slug = safe_segment($match[1]);
        $post = store_read(static function (array $data) use ($slug): ?array {
            $item = find_by_slug($data['posts'], $slug);
            return $item !== null && ($item['published'] ?? false) === true ? $item : null;
        });
        if ($post === null) fail(404, 'not_found');
        json_response($post);
    }
    if ($path === '/api/events' && $method === 'GET') json_response(store_read(static fn(array $data): array => published_events($data['events'])));
    if (preg_match('#^/api/events/([^/]+)$#', $path, $match) && $method === 'GET') {
        $slug = safe_segment($match[1]);
        $event = store_read(static function (array $data) use ($slug): ?array {
            $item = find_by_slug($data['events'], $slug);
            return $item !== null && ($item['published'] ?? false) === true ? $item : null;
        });
        if ($event === null) fail(404, 'not_found');
        json_response($event);
    }

    if (str_starts_with($path, '/api/admin/')) {
        $authenticatedUser = require_admin();
        $passwordChangePath = '/api/admin/users/' . (string) ($authenticatedUser['id'] ?? '');
        if (!empty($authenticatedUser['mustChangePassword']) && !($method === 'PUT' && $path === $passwordChangePath)) fail(403, 'password_change_required');
        if ($path === '/api/admin/posts') {
            if ($method === 'GET') json_response(store_read(static fn(array $data): array => array_values($data['posts'])));
            if ($method === 'POST') {
                $body = read_json_body();
                $item = post_payload($body);
                $created = store_transaction(static function (array &$data) use ($item): array {
                    if (slug_exists($data['posts'], $item['slug'])) fail(409, 'slug_already_exists');
                    $item['id'] = random_id();
                    $data['posts'][] = $item;
                    return $item;
                });
                json_response($created, 201);
            }
        }
        if (preg_match('#^/api/admin/posts/([^/]+)$#', $path, $match)) {
            $id = safe_segment($match[1]);
            if ($method === 'GET') {
                $item = store_read(static function (array $data) use ($id): ?array { foreach ($data['posts'] as $x) if (($x['id'] ?? null) === $id) return $x; return null; });
                if ($item === null) fail(404, 'not_found');
                json_response($item);
            }
            if ($method === 'PUT') {
                $body = read_json_body();
                $updated = store_transaction(static function (array &$data) use ($id, $body): ?array {
                    foreach ($data['posts'] as $index => $old) {
                        if (($old['id'] ?? null) !== $id) continue;
                        $item = post_payload($body, $old);
                        if (slug_exists($data['posts'], $item['slug'], $id)) fail(409, 'slug_already_exists');
                        $item['id'] = $id;
                        $data['posts'][$index] = $item;
                        return $item;
                    }
                    return null;
                });
                if ($updated === null) fail(404, 'not_found');
                json_response($updated);
            }
            if ($method === 'DELETE') {
                $deleted = store_transaction(static function (array &$data) use ($id): bool { foreach ($data['posts'] as $i => $item) if (($item['id'] ?? null) === $id) { array_splice($data['posts'], $i, 1); return true; } return false; });
                if (!$deleted) fail(404, 'not_found');
                json_response(['success' => true]);
            }
        }
        if ($path === '/api/admin/events') {
            if ($method === 'GET') json_response(store_read(static fn(array $data): array => array_values($data['events'])));
            if ($method === 'POST') {
                $body = read_json_body();
                $item = event_payload($body);
                $created = store_transaction(static function (array &$data) use ($item): array {
                    if (slug_exists($data['events'], $item['slug'])) fail(409, 'slug_already_exists');
                    $item['id'] = random_id();
                    $data['events'][] = $item;
                    return $item;
                });
                json_response($created, 201);
            }
        }
        if (preg_match('#^/api/admin/events/([^/]+)$#', $path, $match)) {
            $id = safe_segment($match[1]);
            if ($method === 'GET') {
                $item = store_read(static function (array $data) use ($id): ?array { foreach ($data['events'] as $x) if (($x['id'] ?? null) === $id) return $x; return null; });
                if ($item === null) fail(404, 'not_found');
                json_response($item);
            }
            if ($method === 'PUT') {
                $body = read_json_body();
                $updated = store_transaction(static function (array &$data) use ($id, $body): ?array {
                    foreach ($data['events'] as $index => $old) {
                        if (($old['id'] ?? null) !== $id) continue;
                        $item = event_payload($body, $old);
                        if (slug_exists($data['events'], $item['slug'], $id)) fail(409, 'slug_already_exists');
                        $item['id'] = $id;
                        $data['events'][$index] = $item;
                        return $item;
                    }
                    return null;
                });
                if ($updated === null) fail(404, 'not_found');
                json_response($updated);
            }
            if ($method === 'DELETE') {
                $deleted = store_transaction(static function (array &$data) use ($id): bool { foreach ($data['events'] as $i => $item) if (($item['id'] ?? null) === $id) { array_splice($data['events'], $i, 1); return true; } return false; });
                if (!$deleted) fail(404, 'not_found');
                json_response(['success' => true]);
            }
        }
        if ($path === '/api/admin/messages') {
            if ($method === 'GET') json_response(store_read(static function (array $data): array { $items = array_values($data['messages']); usort($items, static fn(array $a, array $b): int => strcmp((string) ($b['createdAt'] ?? ''), (string) ($a['createdAt'] ?? ''))); return $items; }));
        }
        if (preg_match('#^/api/admin/messages/([^/]+)$#', $path, $match)) {
            $id = safe_segment($match[1]);
            if ($method === 'GET') {
                $item = store_read(static function (array $data) use ($id): ?array { foreach ($data['messages'] as $x) if (($x['id'] ?? null) === $id) return $x; return null; });
                if ($item === null) fail(404, 'not_found');
                json_response($item);
            }
            if ($method === 'PATCH') {
                $body = read_json_body(4096);
                ensure_allowed_keys($body, ['read']);
                if (count($body) !== 1 || !array_key_exists('read', $body)) fail(422, 'invalid_read');
                $read = valid_boolean($body['read'], 'read');
                $updated = store_transaction(static function (array &$data) use ($id, $read): ?array { foreach ($data['messages'] as &$item) if (($item['id'] ?? null) === $id) { $item['read'] = $read; $copy = $item; unset($item); return $copy; } unset($item); return null; });
                if ($updated === null) fail(404, 'not_found');
                json_response($updated);
            }
        }
        if ($path === '/api/admin/upload') {
            if ($method === 'GET') json_response(media_list());
            if ($method === 'POST') json_response(upload_image(), 201);
        }
        if ($path === '/api/admin/settings') {
            if ($method === 'GET') {
                $settings = store_read(static fn(array $data): array => ['web3FormsConfigured' => ($data['settings']['web3FormsKey'] ?? '') !== '']);
                json_response($settings);
            }
            if ($method === 'POST') {
                $body = read_json_body(4096);
                ensure_allowed_keys($body, ['web3FormsKey']);
                $key = valid_text($body['web3FormsKey'] ?? null, 'web3FormsKey', 512, false);
                store_transaction(static function (array &$data) use ($key): void { $data['settings']['web3FormsKey'] = $key; });
                json_response(['ok' => true, 'web3FormsConfigured' => $key !== '']);
            }
        }
        if ($path === '/api/admin/users') {
            if ($method === 'GET') json_response(store_read(static fn(array $data): array => array_map('sanitized_user', array_values($data['users']))));
            if ($method === 'POST') {
                $body = read_json_body(10000);
                ensure_allowed_keys($body, ['username', 'password', 'role']);
                $username = valid_text($body['username'] ?? null, 'username', 64);
                if (text_length($username) < 3 || !isset($body['password']) || !is_string($body['password']) || strlen($body['password']) < 8 || strlen($body['password']) > 4096) fail(422, 'invalid_user_credentials');
                $role = $body['role'] ?? 'admin';
                if (!is_string($role) || !in_array($role, ['admin', 'editor'], true)) fail(422, 'invalid_role');
                $created = store_transaction(static function (array &$data) use ($username, $body, $role): array {
                    foreach ($data['users'] as $user) if (strcasecmp((string) ($user['username'] ?? ''), $username) === 0) fail(409, 'username_already_exists');
                    $user = ['id' => random_id(), 'username' => $username, 'role' => $role, 'passwordHash' => password_hash($body['password'], PASSWORD_DEFAULT), 'mustChangePassword' => true];
                    $data['users'][] = $user;
                    return sanitized_user($user);
                });
                json_response($created, 201);
            }
        }
        if (preg_match('#^/api/admin/users/([^/]+)$#', $path, $match)) {
            $id = safe_segment($match[1]);
            if ($method === 'PUT') {
                $body = read_json_body(10000);
                ensure_allowed_keys($body, ['username', 'password', 'role']);
                if ($body === []) fail(422, 'empty_update');
                $updated = store_transaction(static function (array &$data) use ($id, $body): ?array {
                    foreach ($data['users'] as $index => $user) {
                        if (($user['id'] ?? null) !== $id) continue;
                        if (isset($body['username'])) {
                            $username = valid_text($body['username'], 'username', 64);
                            if (text_length($username) < 3) fail(422, 'invalid_username');
                            foreach ($data['users'] as $other) if (($other['id'] ?? null) !== $id && strcasecmp((string) ($other['username'] ?? ''), $username) === 0) fail(409, 'username_already_exists');
                            $user['username'] = $username;
                        }
                        if (array_key_exists('password', $body)) {
                            if (!is_string($body['password']) || strlen($body['password']) < 8 || strlen($body['password']) > 4096) fail(422, 'invalid_password');
                            $user['passwordHash'] = password_hash($body['password'], PASSWORD_DEFAULT);
                            $user['mustChangePassword'] = false;
                        }
                        if (array_key_exists('role', $body)) {
                            if (!is_string($body['role']) || !in_array($body['role'], ['admin', 'editor'], true)) fail(422, 'invalid_role');
                            $user['role'] = $body['role'];
                        }
                        $data['users'][$index] = $user;
                        return sanitized_user($user);
                    }
                    return null;
                });
                if ($updated === null) fail(404, 'not_found');
                $ownPasswordChanged = $id === (string) ($authenticatedUser['id'] ?? '') && array_key_exists('password', $body);
                if ($ownPasswordChanged) {
                    clear_session();
                    json_response(['user' => $updated, 'loggedOut' => true]);
                }
                json_response($updated);
            }
            if ($method === 'DELETE') {
                $deleted = store_transaction(static function (array &$data) use ($id): bool {
                    foreach ($data['users'] as $i => $user) {
                        if (($user['id'] ?? null) !== $id) continue;
                        if (($user['role'] ?? '') === 'admin' && count(array_filter($data['users'], static fn(array $x): bool => ($x['role'] ?? '') === 'admin')) <= 1) fail(409, 'cannot_delete_last_admin');
                        array_splice($data['users'], $i, 1);
                        return true;
                    }
                    return false;
                });
                if (!$deleted) fail(404, 'not_found');
                json_response(['success' => true]);
            }
        }
    }

    fail(404, 'not_found');
}

try {
    if (PHP_VERSION_ID < 80100) fail(503, 'php_81_required');
    if (!request_is_https()) fail(403, 'https_required');
    if (session_status() !== PHP_SESSION_ACTIVE) {
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        session_name('selma_blog_session');
        session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
        session_start();
    }
    storage_root();
    bootstrap_admin();
    route_request();
} catch (ApiError $error) {
    json_response(['error' => $error->codeName], $error->status);
} catch (Throwable $error) {
    error_log('Selma blog API error: ' . get_class($error));
    json_response(['error' => 'internal_error'], 500);
}
