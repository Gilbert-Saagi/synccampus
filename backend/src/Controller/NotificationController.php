<?php
declare(strict_types=1);

namespace SyncCampus\Controller;

use SyncCampus\Auth;
use SyncCampus\Db;
use SyncCampus\Request;
use SyncCampus\Service\Notifications;

/** The notification bell for Guild staff. */
final class NotificationController
{
    public function list(Request $request): array
    {
        $user = Auth::requireRole($request, Auth::STAFF);
        $result = [
            'unread' => Notifications::unreadCount($user['id']),
            'items' => Notifications::forUser($user['id']),
        ];
        // Delegates also get their open and not-yet-opened assignments, for the workspace overview.
        if ($user['role'] === 'delegate') {
            $row = Db::one(
                "SELECT COUNT(*) AS open_count, SUM(CASE WHEN a.seen_at IS NULL THEN 1 ELSE 0 END) AS unseen
                   FROM assignments a JOIN delegates d ON d.id = a.delegate_id
                  WHERE d.user_id = ? AND a.status = 'active'",
                [$user['id']]
            );
            $result['assigned_open'] = (int) ($row['open_count'] ?? 0);
            $result['assigned_unseen'] = (int) ($row['unseen'] ?? 0);
        }
        return $result;
    }

    /** Body: {"ids": [1, 2]} for specific notifications, or {"all": true}. */
    public function markRead(Request $request): array
    {
        $user = Auth::requireRole($request, Auth::STAFF);
        $in = $request->input();
        Notifications::markRead($user['id'], $in->bool('all') ? null : $in->list('ids'));
        return ['unread' => Notifications::unreadCount($user['id'])];
    }
}
