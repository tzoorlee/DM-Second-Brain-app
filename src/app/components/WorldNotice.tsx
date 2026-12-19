'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { WorldNews, worldNews } from './world-api';
import { useT } from '../i18n/lang';

// On the dashboard, in DM view: takes what the world changed and asks nothing about, and
// says what waits for the DM
export default function WorldNotice({ onFollowed }: { onFollowed: () => void }) {
  const t = useT();
  const [news, setNews] = useState<WorldNews | null>(null);
  const [error, setError] = useState('');

  // Once, when the campaign opens. Asking again would lose what arrived the first time:
  // in development React runs an effect twice.
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const load = async () => {
      try {
        const next = await worldNews();
        setNews(next);
        if (next.followed.pages.length + next.followed.maps.length) onFollowed();
      } catch (err) {
        setError((err as Error).message);
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) return <div className="vault-warning" role="alert">{t.x('The world can’t be followed: {error}', { error: t(error) })}</div>;
  if (!news) return null;
  const { pages, maps } = news.followed;
  const arrived = [pages.length ? t.n(pages.length, '{n} page', '{n} pages') : '', maps.length ? t.n(maps.length, '{n} map', '{n} maps') : ''].filter(Boolean).join(t(' and '));
  if (!arrived && !news.changes.length && !news.problems.length && !news.toBring && !news.newsToLook) return null;
  return (
    <div className="vault-warning world-notice" role="status">
      {arrived && <span>{t.x('Arrived from 🌍 {world}, hidden from the players: {arrived}.', { arrived, world: news.world })}</span>}
      {news.newsToLook > 0 && <Link href="/world">{t.n(news.newsToLook, 'News from the world: {n} thing to look at →', 'News from the world: {n} things to look at →')}</Link>}
      {(news.changes.length > 0 || news.problems.length > 0) && (
        <Link href="/world">{t.n(news.changes.length + news.problems.length, 'The world has changed: {n} thing to look at →', 'The world has changed: {n} things to look at →')}</Link>
      )}
      {news.toBring > 0 && <Link href="/world/bring">{t.n(news.toBring, 'Bring to the world: {n} thing to look at →', 'Bring to the world: {n} things to look at →')}</Link>}
    </div>
  );
}
