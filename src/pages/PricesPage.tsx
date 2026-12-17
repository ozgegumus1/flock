import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Search, Trash2, MapPin, Store } from 'lucide-react'
import { supabase } from '../supabase'
import { useToast } from '../context/ToastContext'
import { useAuth } from '../context/AuthContext'
import ConfirmModal from '../components/ConfirmModal'
import Seo from '../components/Seo'

interface PriceReport {
    id: string
    product_name: string
    price: number
    store_name: string
    city: string | null
    note: string | null
    image_url: string | null
    seen_on: string
    created_at: string
    is_mine: boolean
}

type SortMode = 'new' | 'cheap'

// Türkçe harfleri sadeleştirir: "Çikolata" -> "cikolata", "ŞEKERLEME" -> "sekerleme"
const normalize = (text: string) =>
    text
        .toLocaleLowerCase('tr-TR')
        .replace(/ı/g, 'i')
        .replace(/ş/g, 's')
        .replace(/ç/g, 'c')
        .replace(/ö/g, 'o')
        .replace(/ü/g, 'u')
        .replace(/ğ/g, 'g')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()

// İki kelime arasında kaç harf farkı olduğunu sayar (1 harf yanlış = 1 fark)
const editDistance = (a: string, b: string): number => {
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i)

    for (let i = 1; i <= a.length; i++) {
        let diagonal = prev[0]
        prev[0] = i

        for (let j = 1; j <= b.length; j++) {
            const temp = prev[j]
            prev[j] = Math.min(
                prev[j] + 1,
                prev[j - 1] + 1,
                diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)
            )
            diagonal = temp
        }
    }

    return prev[b.length]
}

// Aranan kelime, ürün adındaki kelimelerden birine benziyor mu?
const wordMatches = (token: string, words: string[]): boolean => {
    const allowed = token.length <= 3 ? 0 : token.length <= 6 ? 1 : 2

    return words.some((word) => {
        if (word.includes(token)) return true
        if (allowed === 0) return false
        // Hem tam kelimeye hem de aynı uzunluktaki başlangıcına bakarız (eksik yazılmış olabilir)
        return (
            editDistance(token, word) <= allowed ||
            editDistance(token, word.slice(0, token.length)) <= allowed
        )
    })
}

const matchesSearch = (productName: string, query: string): boolean => {
    const tokens = normalize(query).split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return true

    const words = normalize(productName).split(/[^a-z0-9]+/).filter(Boolean)
    return tokens.every((token) => wordMatches(token, words))
}

const formatPrice = (value: number) =>
    `${Number(value).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} TL`

const formatDate = (value: string) =>
    new Date(`${value}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })

function PricesPage() {
    const { showToast } = useToast()
    const { user } = useAuth()
    const navigate = useNavigate()

    const [reports, setReports] = useState<PriceReport[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [store, setStore] = useState('')
    const [sort, setSort] = useState<SortMode>('new')
    const [deleteId, setDeleteId] = useState<string | null>(null)

    const load = async () => {
        const { data, error } = await supabase
            .from('price_reports_public')
            .select('id, product_name, price, store_name, city, note, image_url, seen_on, created_at, is_mine')
            .order('created_at', { ascending: false })
            .limit(300)

        if (error) {
            showToast('Fiyatlar yüklenemedi. Lütfen tekrar dene.', 'error')
        }

        setReports((data ?? []) as PriceReport[])
        setLoading(false)
    }

    useEffect(() => {
        load()
    }, [])

    // Aynı üründen en az 2 fiyat varsa, en düşüğüne "En ucuz" rozeti koyarız
    const cheapestIds = useMemo(() => {
        const groups = new Map<string, PriceReport[]>()
        reports.forEach((r) => {
            const key = normalize(r.product_name)
            groups.set(key, [...(groups.get(key) ?? []), r])
        })

        const ids = new Set<string>()
        groups.forEach((list) => {
            if (list.length < 2) return
            const min = Math.min(...list.map((r) => Number(r.price)))
            list.filter((r) => Number(r.price) === min).forEach((r) => ids.add(r.id))
        })
        return ids
    }, [reports])

    const stores = useMemo(() => {
        const counts = new Map<string, number>()
        reports.forEach((r) => counts.set(r.store_name, (counts.get(r.store_name) ?? 0) + 1))
        return Array.from(counts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12)
            .map(([name]) => name)
    }, [reports])

    const visible = useMemo(() => {
        const list = reports.filter((r) => {
            if (store && r.store_name !== store) return false
            if (!matchesSearch(r.product_name, search)) return false
            return true
        })

        if (sort === 'cheap') {
            return [...list].sort((a, b) => Number(a.price) - Number(b.price))
        }
        return list
    }, [reports, search, store, sort])

    const goAdd = () => {
        if (!user) {
            showToast('Fiyat paylaşmak için giriş yapmalısın.', 'info')
            navigate('/giris')
            return
        }
        navigate('/fiyat-ekle')
    }

    const confirmDelete = async () => {
        if (!deleteId) return

        const id = deleteId
        setDeleteId(null)

        const { error } = await supabase.rpc('delete_price_report', { p_id: id })

        if (error) {
            showToast('Silinemedi, lütfen tekrar dene.', 'error')
            return
        }

        setReports((prev) => prev.filter((r) => r.id !== id))
        showToast('Fiyat silindi.', 'success')
    }

    const chip = (active: boolean) =>
        `shrink-0 text-sm font-medium rounded-full px-4 py-1.5 border transition ${
            active
                ? 'bg-purple-600 border-purple-600 text-white'
                : 'bg-gray-900 border-gray-800 text-gray-300 hover:text-ink'
        }`

    return (
        <div className="min-h-screen">
            <Seo
                title="Ne nerede ne kadar - Flock"
                description="Marketlerde gördüğün fiyatları anonim olarak paylaş, aynı ürünün hangi markette ne kadar olduğunu karşılaştır."
            />

            <div className="sticky top-0 z-10 bg-gray-950/85 backdrop-blur border-b border-gray-800">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-ink font-bold text-xl">🛒 Ne nerede ne kadar</h1>
                        <p className="text-gray-500 text-xs mt-0.5">
                            Gördüğün fiyatı paylaş, kimse fazla ödemesin. Paylaşanlar anonim.
                        </p>
                    </div>
                    <button
                        onClick={goAdd}
                        className="shrink-0 flex items-center gap-1.5 bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold rounded-full px-4 py-2 transition"
                    >
                        <Plus size={16} />
                        Fiyat ekle
                    </button>
                </div>

                <div className="px-4 pb-3">
                    <div className="relative">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Ürün ara (ör. süt, şekerleme, deterjan)"
                            className="w-full bg-gray-900 border border-gray-800 rounded-full pl-10 pr-4 py-2.5 text-sm text-ink placeholder-gray-500 focus:outline-none focus:border-purple-500"
                        />
                    </div>

                    <div className="flex gap-2 overflow-x-auto mt-3" style={{ scrollbarWidth: 'none' }}>
                        <button onClick={() => setSort('new')} className={chip(sort === 'new')}>
                            En yeni
                        </button>
                        <button onClick={() => setSort('cheap')} className={chip(sort === 'cheap')}>
                            En ucuz
                        </button>
                        <span className="shrink-0 w-px bg-gray-800 mx-1" />
                        <button onClick={() => setStore('')} className={chip(store === '')}>
                            Tüm marketler
                        </button>
                        {stores.map((name) => (
                            <button key={name} onClick={() => setStore(name)} className={chip(store === name)}>
                                {name}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {loading ? (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 p-4">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="bg-gray-900 border border-gray-800 rounded-2xl h-64 animate-pulse" />
                    ))}
                </div>
            ) : visible.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center px-6">
                    <p className="text-4xl">🛒</p>
                    <p className="text-ink font-bold mt-3">
                        {reports.length === 0 ? 'Henüz fiyat paylaşılmamış' : 'Aramana uygun fiyat bulunamadı'}
                    </p>
                    <p className="text-gray-500 text-sm mt-1">İlk fiyatı sen paylaş, herkes görsün.</p>
                    <button
                        onClick={goAdd}
                        className="mt-4 bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold px-5 py-2 rounded-full transition"
                    >
                        Fiyat ekle
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 p-4">
                    {visible.map((r) => (
                        <article
                            key={r.id}
                            className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden flex flex-col"
                        >
                            <div className="relative aspect-square bg-gray-800">
                                {r.image_url ? (
                                    <img
                                        src={r.image_url}
                                        alt={r.product_name}
                                        loading="lazy"
                                        className="w-full h-full object-cover"
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center text-5xl">🛍️</div>
                                )}

                                {cheapestIds.has(r.id) && (
                                    <span className="absolute top-2 left-2 bg-green-600 text-white text-[11px] font-bold rounded-full px-2.5 py-1">
                                        En ucuz
                                    </span>
                                )}
                            </div>

                            <div className="p-3 flex flex-col gap-1 flex-1">
                                <h2 className="text-ink font-bold text-sm leading-snug line-clamp-2">{r.product_name}</h2>
                                <p className="text-purple-300 font-bold text-xl">{formatPrice(r.price)}</p>

                                <p className="text-gray-300 text-sm flex items-center gap-1.5 truncate">
                                    <Store size={14} className="shrink-0 text-gray-500" />
                                    <span className="truncate">{r.store_name}</span>
                                </p>

                                {r.city && (
                                    <p className="text-gray-500 text-xs flex items-center gap-1.5 truncate">
                                        <MapPin size={13} className="shrink-0" />
                                        <span className="truncate">{r.city}</span>
                                    </p>
                                )}

                                {r.note && <p className="text-gray-400 text-xs mt-1 line-clamp-3">{r.note}</p>}

                                <div className="flex items-center justify-between mt-auto pt-2">
                                    <span className="text-gray-500 text-xs">{formatDate(r.seen_on)} · Anonim</span>
                                    {r.is_mine && (
                                        <button
                                            onClick={() => setDeleteId(r.id)}
                                            className="text-gray-500 hover:text-red-400 transition"
                                            aria-label="Fiyatı sil"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </article>
                    ))}
                </div>
            )}

            {!user && !loading && (
                <p className="text-center text-gray-500 text-sm pb-6">
                    Fiyat paylaşmak için{' '}
                    <Link to="/giris" className="text-purple-300 font-bold">
                        giriş yap
                    </Link>
                    .
                </p>
            )}

            <ConfirmModal
                open={deleteId !== null}
                title="Bu fiyatı silmek istiyor musun?"
                message="Silinen fiyat herkesin ekranından kalkar."
                confirmText="Sil"
                danger
                onConfirm={confirmDelete}
                onCancel={() => setDeleteId(null)}
            />
        </div>
    )
}

export default PricesPage