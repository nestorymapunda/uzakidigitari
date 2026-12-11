import { useEffect, useState } from 'react'
import { BrandMark } from '../../components/BrandMark'

const SLIDES = [
  { src: '/auth/auth-slide-pos.jpg', label: 'Mauzo' },
  { src: '/auth/auth-slide-stock.jpg', label: 'Stock' },
  { src: '/auth/auth-slide-monitor.jpg', label: 'Matawi' },
]

const BRAND = 'UZA KIDIGITALI'

export function AuthShowcase({ marquee = false }: { marquee?: boolean }) {
  const [slide, setSlide] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlide(current => (current + 1) % SLIDES.length)
    }, 5200)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <aside className="auth-brand auth-brand-slides">
      {SLIDES.map((item, index) => (
        <img
          key={item.src}
          src={item.src}
          alt=""
          className={`auth-slide ${index === slide ? 'is-active' : ''}`}
        />
      ))}
      <div className="auth-slide-scrim" />
      <div className="auth-brand-mark">
        <div className="auth-brand-mark-icon"><BrandMark size={26} /></div>
        {!marquee && <div className="auth-brand-mark-text">{BRAND}</div>}
      </div>

      {marquee && (
        <div className="auth-marquee" aria-hidden="true">
          <div className="auth-marquee-track">
            {Array.from({ length: 8 }, (_, index) => (
              <span key={index}>{BRAND}</span>
            ))}
          </div>
        </div>
      )}

      <div className="auth-slide-dots" role="tablist" aria-label="Picha za biashara">
        {SLIDES.map((item, index) => (
          <button
            key={item.src}
            type="button"
            className={index === slide ? 'is-active' : ''}
            aria-label={item.label}
            onClick={() => setSlide(index)}
          />
        ))}
      </div>
    </aside>
  )
}
