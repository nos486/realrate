/**
 * AiModelsCard.jsx — Which AI model does what: the engine that hears every voice feature (the SMS
 * microphone, the «+» assistant) and the model of the news section (screening, summarizing
 * and the daily analysis)
 *
 * Both lists come from the server (config/voiceEngines.js, config/aiModels.js). The choice is stored
 * on the server and applies to everyone at once. «بررسی اتصال Claude» sends one tiny request from the
 * API Worker to Anthropic and shows what Anthropic answered, as it is, to copy when something is wrong.
 */

import React, { useEffect, useState } from 'react';
import { Save, Cpu, PlugZap } from 'lucide-react';
import { Button } from '../../../shared/ui/index.js';
import { useFeedback } from '../../../shared/ui/FeedbackProvider.jsx';
import { getAiSettings, saveAiSettings, checkClaude } from '../api/adminApi.js';
import { AdminCard } from './AdminPage.jsx';

export default function AiModelsCard() {
  const { toast } = useFeedback();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ voiceEngine: '', newsModel: '', newsDailyCalls: '' });
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState(null);

  const handleCheck = async () => {
    setChecking(true);
    setCheck(null);
    try {
      setCheck(await checkClaude());
    } catch (err) {
      setCheck({ ok: false, status: err.status || 0, message: err.message || 'درخواست بررسی ناموفق بود.' });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    getAiSettings()
      .then((res) => { setData(res); setForm({ voiceEngine: res.voiceEngine, newsModel: res.newsModel, newsDailyCalls: String(res.newsDailyCalls) }); })
      .catch((err) => toast.error(err.message || 'خواندن تنظیمات مدل‌ها ناموفق بود.'));
  }, [toast]);

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const dirty = data && (form.voiceEngine !== data.voiceEngine || form.newsModel !== data.newsModel || Number(form.newsDailyCalls) !== data.newsDailyCalls);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await saveAiSettings({ ...form, newsDailyCalls: Number(form.newsDailyCalls) });
      setData(res);
      setForm((prev) => ({ ...prev, newsDailyCalls: String(res.newsDailyCalls) }));
      toast.success(res.message || 'ذخیره شد.');
    } catch (err) {
      toast.error(err.message || 'ذخیره نشد.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminCard as="form" icon={<Cpu size={18} />} title="مدل‌های هوش مصنوعی" subtitle="موتور تشخیص صدا و مدل اخبار؛ برای همه‌ی کاربران اعمال می‌شود" onSubmit={handleSubmit}>
      <div className="ui-input-group">
        <label htmlFor="aiVoiceEngine" className="ui-input-label">موتور تشخیص صدا (پیامک، دکمه‌ی «+»، نوشتن با صدا)</label>
        <select id="aiVoiceEngine" className="ui-input-control" value={form.voiceEngine} onChange={set('voiceEngine')} disabled={!data}>
          {(data?.voiceEngines || []).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>
      <div className="ui-input-group">
        <label htmlFor="aiNewsModel" className="ui-input-label">مدل اخبار (فیلتر و خلاصه‌ی خبرها و تحلیل روزانه)</label>
        <select id="aiNewsModel" className="ui-input-control" value={form.newsModel} onChange={set('newsModel')} disabled={!data}>
          {(data?.newsModels || []).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>
      <div className="ui-input-group">
        <label htmlFor="aiNewsDailyCalls" className="ui-input-label">سهمیه‌ی روزانه‌ی مدل اخبار (تعداد درخواست در روز)</label>
        <input
          id="aiNewsDailyCalls"
          type="number"
          inputMode="numeric"
          className="ui-input-control"
          min={data?.newsDailyCallsRange?.min}
          max={data?.newsDailyCallsRange?.max}
          step="1"
          value={form.newsDailyCalls}
          onChange={set('newsDailyCalls')}
          disabled={!data}
        />
        <span className="ui-input-hint">
          وقتی تمام شود خبرها تا روز بعد فقط با کلیدواژه بررسی می‌شوند. بین {data?.newsDailyCallsRange?.min} و {data?.newsDailyCallsRange?.max}؛ هر دقیقه حداکثر ۳ درخواست فرستاده می‌شود.
        </span>
      </div>
      <Button type="submit" size="sm" icon={<Save size={14} />} loading={saving} disabled={!dirty}>
        ذخیره مدل‌ها
      </Button>
      <div className="ui-input-group">
        <Button type="button" size="sm" variant="secondary" icon={<PlugZap size={14} />} loading={checking} onClick={handleCheck}>
          بررسی اتصال Claude
        </Button>
        <span className="ui-input-hint">یک درخواست کوچک از ورکر API به Anthropic می‌فرستد و جواب را همان‌طور که هست نشان می‌دهد.</span>
        {check && (
          <output aria-live="polite" className="ui-input-hint">
            <strong>{check.ok ? '✅ اتصال برقرار است' : '❌ اتصال برقرار نشد'}</strong>
            <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', userSelect: 'all', textAlign: 'start' }}>
              {JSON.stringify(check, null, 2)}
            </pre>
          </output>
        )}
      </div>
    </AdminCard>
  );
}
