'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { countOf, WorldNews, worldNews } from './world-api';

// On the dashboard, in DM view: takes what the world changed and asks nothing about, and
// says what waits for the DM
export default function WorldNotice({ onFollowed }: { onFollowed: () => void }) {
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

  if (error) return <div className="vault-warning" role="alert">The world can’t be followed: {error}</div>;
  if (!news) return null;
  const { pages, maps } = news.followed;
  const arrived = [pages.length ? countOf(pages.length, 'page') : '', maps.length ? countOf(maps.length, 'map') : ''].filter(Boolean).join(' and ');
  if (!arrived && !news.changes.length && !news.problems.length && !news.toBring && !news.newsToLook) return null;
  return (
    <div className="vault-warning world-notice" role="status">
      {arrived && <span>{arrived} arrived from 🌍 {news.world}, hidden from the players.</span>}
      {news.newsToLook > 0 && <Link href="/world">News from the world: {countOf(news.newsToLook, 'thing')} to look at →</Link>}
      {(news.changes.length > 0 || news.problems.length > 0) && (
        <Link href="/world">The world has changed: {countOf(news.changes.length + news.problems.length, 'thing')} to look at →</Link>
      )}
      {news.toBring > 0 && <Link href="/world/bring">Bring to the world: {countOf(news.toBring, 'thing')} to look at →</Link>}
    </div>
  );
}
