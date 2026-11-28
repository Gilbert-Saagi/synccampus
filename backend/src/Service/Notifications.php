<?php
declare(strict_types=1);

namespace SyncCampus\Service;

use SyncCampus\Auth;
use SyncCampus\Db;
use SyncCampus\Time;

/**
 * In-app notifications for Guild staff. They are written when something needs
 * a person's attention (a concern assigned to them, a reminder, an escalation,
 * a student reply) and shown as a bell with an unread count on the dashboard
 * and in the workspace. A failed notification never blocks the action itself.
 */
final class Notifications
{
    private const KEEP = 50; // newest notifications returned to the bell

    public static function toUser(int $userId, string $kind, string $title, string $body = '', string $link = ''): void
    {
        try {
            Db::insert('notifications', [
                'user_id' => $userId,
                'kind' => $kind,
                'title' => mb_substr($title, 0, 200),
                'body' => mb_substr($body, 0, 500),
                'link' => mb_substr($link, 0, 300),
                'created_at' => Time::now(),
                'read_at' => null,
            ]);
        } catch (\Throwable) {
            // Notifications are a convenience; the action that triggered one still succeeds.
        }
    }

    /** Every active Guild President and Vice. */
    public static function toLeaders(string $kind, string $title, string $body = '', string $link = '/staff/'): void
    {
        $roles = implode(',', array_map(static fn ($r) => "'$r'", Auth::LEADERS));
        foreach (Db::all("SELECT id FROM users WHERE is_active = TRUE AND role IN ($roles)") as $u) {
            self::toUser((int) $u['id'], $kind, $title, $body, $link);
        }
    }

    /** The delegate currently holding a concern, if any. */
    public static function holderOf(int $concernId): ?int
    {
        $userId = Db::value(
            "SELECT d.user_id FROM assignments a JOIN delegates d ON d.id = a.delegate_id
              WHERE a.concern_id = ? AND a.status = 'active' ORDER BY a.id DESC LIMIT 1",
            [$concernId]
        );
        return $userId === null ? null : (int) $userId;
    }

    public static function toHolder(int $concernId, string $kind, string $title, string $body = ''): void
    {
        $userId = self::holderOf($concernId);
        if ($userId !== null) {
            self::toUser($userId, $kind, $title, $body, '/staff/');
        }
    }

    /** Short label for a concern in a notification, e.g. `SC-AB12CD "Wi-Fi down" (High)`. */
    public static function label(array $concern): string
    {
        return sprintf('%s "%s" (%s)', $concern['reference'], $concern['title'], $concern['priority_level']);
    }

    public static function forUser(int $userId): array
    {
        $rows = Db::all(
            'SELECT id, kind, title, body, link, created_at, read_at FROM notifications
              WHERE user_id = ? ORDER BY id DESC LIMIT ' . self::KEEP,
            [$userId]
        );
        return array_map(static fn ($n) => [
            'id' => (int) $n['id'],
            'kind' => $n['kind'],
            'title' => $n['title'],
            'body' => $n['body'],
            'link' => $n['link'],
            'at' => Time::iso($n['created_at']),
            'read' => $n['read_at'] !== null,
        ], $rows);
    }

    public static function unreadCount(int $userId): int
    {
        return (int) Db::value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [$userId]);
    }

    /** @param list<int>|null $ids null marks everything read */
    public static function markRead(int $userId, ?array $ids): void
    {
        if ($ids === null) {
            Db::run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [Time::now(), $userId]);
            return;
        }
        $ids = array_values(array_filter(array_map('intval', $ids), static fn ($id) => $id > 0));
        if (!$ids) {
            return;
        }
        $marks = implode(',', array_fill(0, count($ids), '?'));
        Db::run(
            "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN ($marks)",
            [Time::now(), $userId, ...$ids]
        );
    }
}
