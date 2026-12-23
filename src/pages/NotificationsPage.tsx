import { useState } from 'react';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import {
  deleteNotificationInFirestore,
  markNotificationReadInFirestore,
} from '../services/firestoreStore';
import type { AppPage, NotificationItem } from '../types/creatorshield';

interface NotificationsPageProps {
  notifications: NotificationItem[];
  cloudUid: string | null;
  onRefresh: () => void;
  onNavigate: (page: AppPage) => void;
}

export function NotificationsPage({
  notifications,
  cloudUid,
  onRefresh,
  onNavigate,
}: NotificationsPageProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  const handleMarkRead = async (id: string) => {
    if (cloudUid) {
      await markNotificationReadInFirestore(
        cloudUid,
        id,
        notifications.map((n) => n.id)
      );
    } else {
      await api.markNotificationRead(id);
    }
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (cloudUid) {
      await deleteNotificationInFirestore(cloudUid, id);
    } else {
      await api.deleteNotification(id);
    }
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Notifications</h2>
          <p className="text-sm text-[#A3A3A3]">
            Alerts for content registrations, Polygon proofs, scan completions, and detected matches.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#191919] border border-white/10">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded text-xs font-medium ${
                filter === 'all' ? 'bg-[#F5D547] text-[#101010]' : 'text-[#A3A3A3]'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded text-xs font-medium ${
                filter === 'unread' ? 'bg-[#F5D547] text-[#101010]' : 'text-[#A3A3A3]'
              }`}
            >
              Unread ({notifications.filter((n) => !n.isRead).length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleMarkRead('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547] text-xs font-medium text-white whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[#F5D547]" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {visible.length === 0 ? (
          <div className="p-12 rounded-xl border border-white/10 bg-[#191919] text-center space-y-2">
            <Bell className="w-7 h-7 text-[#A3A3A3] mx-auto" />
            <p className="text-sm text-[#A3A3A3]">No notifications in this view.</p>
          </div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={`p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.isRead
                  ? 'border-white/10 bg-[#141414]'
                  : 'border-[#F5D547]/40 bg-[#191919]'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-[#F5D547] uppercase">{n.type}</span>
                  <span className="text-[#A3A3A3]">·</span>
                  <span className="font-mono text-[#A3A3A3]">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                  {n.isDemo && <span className="font-mono text-[#F5A623]">· DEMO DATA</span>}
                </div>
                <h3 className="font-display text-base font-semibold text-white">{n.title}</h3>
                <p className="text-sm text-[#A3A3A3]">{n.message}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {n.relatedPage && (
                  <button
                    type="button"
                    onClick={() => onNavigate(n.relatedPage!)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs font-medium text-white"
                  >
                    Open
                  </button>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#F5D547] text-[#101010] text-xs font-semibold"
                  >
                    Mark Read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  aria-label={`Delete notification ${n.title}`}
                  className="p-2 rounded-lg border border-white/10 text-[#A3A3A3] hover:text-[#F05252]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
