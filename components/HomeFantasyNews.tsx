'use client'

import { useEffect, useState } from 'react'
import type { NewsArticle } from '../lib/types'

function timeLabel(value:string){
  const date=new Date(value)
  if(Number.isNaN(date.getTime()))return 'ESPN'
  const diff=Math.max(0,Date.now()-date.getTime())
  const hours=Math.floor(diff/3600000)
  if(hours<1)return 'ESPN · Just now'
  if(hours<24)return `ESPN · ${hours}h ago`
  const days=Math.floor(hours/24)
  return `ESPN · ${days}d ago`
}

export default function HomeFantasyNews(){
  const [articles,setArticles]=useState<NewsArticle[]>([])

  useEffect(()=>{
    let current: AbortController | undefined
    function refresh() {
      if (document.hidden || current) return
      const controller = new AbortController()
      current = controller
      fetch('/api/news?fantasy=1&limit=4', { cache: 'no-store', signal: controller.signal })
        .then(response => response.ok ? response.json() : null)
        .then(data => { if (Array.isArray(data?.articles) && !controller.signal.aborted) setArticles(data.articles.slice(0, 4)) })
        .catch(() => {})
        .finally(() => { current = undefined })
    }
    refresh()
    const timer = window.setInterval(refresh, 300000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      current?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  },[])

  if(!articles.length)return null

  return <FantasyStories articles={articles} />
}

export function FantasyStories({articles, expanded = false, status}: {
  articles: NewsArticle[]
  expanded?: boolean
  status?: string
}) {
  return <section className="og-fantasy-news si-news" aria-label="ESPN fantasy football news">
    <header><h2>Fantasy News</h2></header>
    {status && <p role="status">{status}</p>}
    {articles.map((article, index) => {
      const url = /^https?:\/\//i.test(article.url) ? article.url : ''
      const Wrapper = url ? 'a' : 'article'
      return <Wrapper key={article.url || article.headline} className="og-fantasy-news-row si-story"
        data-lead={index === 0} {...(url ? {href: url, target: '_blank', rel: 'noopener noreferrer'} : {})}>
        {article.image && <img src={article.image} alt="" loading="lazy" onError={event => {event.currentTarget.hidden = true}} />}
        <span className="si-story-copy">
          <b>{article.headline}</b>
          {expanded && article.description && article.headline !== article.description && <span>{article.description}</span>}
          <small>{timeLabel(article.published)}{url && <span aria-hidden="true"> ↗</span>}</small>
        </span>
      </Wrapper>
    })}
  </section>
}
