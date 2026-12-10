'use client'

import { useEffect, useMemo, useState } from 'react'
import type { NewsArticle } from '../lib/types'

import GameBoard, { type ScoreGame } from './GameBoard'

export default function ScoresView() {
  const [news, setNews] = useState<NewsArticle[]>([])
  const [games, setGames] = useState<ScoreGame[]>([])
  const [received, setReceived] = useState(0)
  const [scoreStatus, setScoreStatus] = useState('Loading NFL scores…')
  const [newsStatus, setNewsStatus] = useState('Loading ESPN articles…')

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const load = async (path: string) => {
      const response = await fetch(path, options)
      if (!response.ok) throw new Error(`Could not refresh ${path}`)
      return response.json()
    }
    let pending = false
    let timer: number
    const loadScores = async () => {
      if (document.hidden || pending || controller.signal.aborted) return
      clearTimeout(timer)
      pending = true
      let delay = 60000
      try {
        const data = await load('/api/scoreboard')
        if (controller.signal.aborted) return
        setGames(data.games || [])
        setReceived(Date.now())
        setScoreStatus(data.games?.length ? '' : 'No NFL games are currently listed.')
        if (data.games?.some((g: ScoreGame) => g.state === 'in')) delay = 15000
      } catch {
        if (!controller.signal.aborted) setScoreStatus('Score update unavailable. Waiting for ESPN.')
      } finally {
        pending = false
        if (!controller.signal.aborted) timer = window.setTimeout(loadScores, delay)
      }
    }
    const loadNews = () => {
      if (document.hidden) return
      void load('/api/news?fantasy=1').then(data => {
        setNews(data.articles || [])
        setNewsStatus(data.articles?.length ? '' : 'No ESPN fantasy articles are currently listed.')
      }).catch(() => {
        if (!controller.signal.aborted) setNewsStatus('ESPN news could not refresh.')
      })
    }
    loadScores()
    loadNews()
    document.addEventListener('visibilitychange', loadScores)
    const newsTimer = window.setInterval(loadNews, 300000)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', loadScores)
      window.clearInterval(newsTimer)
    }
  }, [])

  const latestArticles = useMemo(() => news.slice(0, 4), [news])

  return <>
    <h1>Scores &amp; News</h1>

    <GameBoard games={games} received={received} error={scoreStatus} />

    <div className="section-heading shiva-blast-heading"><h2>Latest ESPN</h2></div>
    {latestArticles.length > 0 ? (
      <div className="blast-list">
        {latestArticles.map((article) => (
          <a
            className={"blast-card"+(article===latestArticles[0]&&article.image?" iq-lead-story":"")}
            href={article.url || '#'}
            target={article.url ? '_blank' : undefined}
            rel="noreferrer"
            key={`${article.published || ''}-${article.headline}`}
          >
            {article.image
              ? <img src={article.image} alt="" />
              : <div className="blast-fallback" aria-hidden="true" />}
            <div className="blast-copy">
              <b>{article.headline}</b>
              <p>{article.description}</p>
              <span>{article.url ? 'Open story →' : 'ESPN story'}</span>
            </div>
          </a>
        ))}
      </div>
    ) : <div className="panel loading-panel">{newsStatus}</div>}
  </>
}
