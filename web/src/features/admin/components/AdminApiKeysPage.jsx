/**
 * AdminApiKeysPage.jsx — The partner API keys (/admin/api-keys, کلیدهای API): the keys another service's
 * server (such as the TalaFi customer app) reads the news with. A key is made here, shown once, kept on the
 * server only as a hash, and can be revoked on its own; each key has a name and shows when it was last used.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Copy, Plus } from 'lucide-react';
import { Button, Input } from '../../../shared/ui/index.js';
import { useFeedback } from '../../../shared/ui/FeedbackProvider.jsx';
import { getApiKeys, createApiKey, revokeApiKey } from '../api/adminApi.js';
import { formatDateTime } from '../utils/adminFormat.js';
import AdminPage, { AdminCard, AdminList, AdminListRow, AdminNotice, AdminStatus } from './AdminPage.jsx';

export default function AdminApiKeysPage() {
  const { confirm, toast } = useFeedback();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  /** The key just made: the only time it can be seen */
  const [fresh, setFresh] = useState(null);

  const load = useCallback(() => {
    getApiKeys().then((d) => { setError(''); setData(d); }).catch((e) => setError(e?.message || 'خطا در دریافت کلیدها'));
  }, []);
  useEffect(load, [load]);

  const make = async (e) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const res = await createApiKey(name.trim());
      setFresh({ key: res.key, name: res.item.name });
      setName('');
      load();
    } catch (err) {
      toast.error(err?.message || 'ساخت کلید ممکن نشد');
    } finally {
      setBusy(false);
    }
  };

  const copy = () => navigator.clipboard?.writeText(fresh.key).then(() => toast.success('کلید کپی شد.'));

  const revoke = async (k) => {
    const ok = await confirm({
      title: 'ابطال کلید',
      message: `کلید «${k.name}» برای همیشه باطل شود؟ سرویسی که از آن استفاده می‌کند دیگر اخبار را نمی‌گیرد (تا یک دقیقه طول می‌کشد).`,
      confirmLabel: 'باطل شود',
      danger: true,
    });
    if (!ok) return;
    try {
      await revokeApiKey(k.id);
      toast.success('کلید باطل شد.');
      load();
    } catch (err) {
      toast.error(err?.message || 'ابطال ممکن نشد');
    }
  };

  const keys = data?.keys || [];
  return (
    <AdminPage section="apikeys" loading={!data && !error} error={data ? '' : error} onRetry={load}>
      <AdminCard icon={<KeyRound size={18} />} title="ساخت کلید" subtitle="برای هر سرویس یک کلید جدا بسازید">
        <p className="admin-card-hint">
          کلید فقط یک بار نشان داده می‌شود و روی سرور فقط اثر انگشت آن (hash) می‌ماند؛ اگر گم شد، کلید تازه بسازید و قدیمی را باطل کنید.
          سرویس دیگر باید کلید را در هدر <bdi dir="ltr">Authorization: Bearer …</bdi> بفرستد؛ این کلید فقط خواندن اخبار و تحلیل روز را می‌دهد
          (<bdi dir="ltr">/api/v1/partner/news</bdi> و <bdi dir="ltr">/api/v1/partner/news/today</bdi>).
        </p>
        <form onSubmit={make} className="admin-inline-form">
          <Input id="admin-api-key-name" label="نام کلید" placeholder="مثلاً: اپ مشتریان تالافی" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <Button type="submit" icon={<Plus size={16} />} loading={busy} disabled={!name.trim()}>ساخت کلید</Button>
        </form>
        {fresh && (
          <AdminNotice tone="ok" onClose={() => setFresh(null)}>
            <strong>{`کلید «${fresh.name}» ساخته شد.`}</strong>
            <p>این کلید را همین حالا کپی کنید؛ بعد از بستن این پیام دیگر دیده نمی‌شود.</p>
            <code className="admin-secret" dir="ltr">{fresh.key}</code>
            <div>
              <Button variant="secondary" icon={<Copy size={16} />} onClick={copy}>کپی کلید</Button>
            </div>
          </AdminNotice>
        )}
      </AdminCard>

      <AdminCard title="کلیدها" subtitle={data ? `${keys.filter((k) => !k.revokedAt).length} کلید فعال از حداکثر ${data.max}` : ''}>
        {keys.length === 0 ? (
          <AdminStatus>هنوز کلیدی ساخته نشده است.</AdminStatus>
        ) : (
          <AdminList label="کلیدهای API">
            {keys.map((k) => (
              <AdminListRow
                key={k.id}
                off={!!k.revokedAt}
                title={<>{k.name} <bdi dir="ltr" className="admin-muted">{k.prefix}…</bdi></>}
                meta={(
                  <AdminStatus tone={k.revokedAt ? 'warn' : undefined}>
                    {k.revokedAt
                      ? `باطل‌شده در ${formatDateTime(k.revokedAt)}`
                      : `ساخته‌شده ${formatDateTime(k.createdAt)} · ${k.lastUsedAt ? `آخرین استفاده ${formatDateTime(k.lastUsedAt)}` : 'هنوز استفاده نشده'}`}
                  </AdminStatus>
                )}
                actions={!k.revokedAt && <Button variant="danger" size="sm" onClick={() => revoke(k)}>ابطال</Button>}
              />
            ))}
          </AdminList>
        )}
      </AdminCard>
    </AdminPage>
  );
}
