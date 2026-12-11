'use client'

import { useEffect, useState } from 'react'
import type { NewsArticle } from '../lib/types'

import { FantasyStories } from './HomeFantasyNews'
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
    document.addEventListener('visibilitychange', loadNews)
    const newsTimer = window.setInterval(loadNews, 300000)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', loadScores)
      document.removeEventListener('visibilitychange', loadNews)
      window.clearInterval(newsTimer)
    }
  }, [])

  return <div className="si-scores">
    <GameBoard games={games} received={received} error={scoreStatus} />
    <FantasyStories articles={news} expanded status={newsStatus} />
  </div>
}
