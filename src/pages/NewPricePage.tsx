import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ImagePlus, X } from 'lucide-react'
import { supabase } from '../supabase'
import { useToast } from '../context/ToastContext'
import { convertIfHeic, resizeImage } from '../utils/imageHelpers'
import Seo from '../components/Seo'

const STORE_SUGGESTIONS = [
    'A101', 'BİM', 'ŞOK', 'Migros', 'CarrefourSA', 'Macrocenter', 'Hakmar', 'File',
    'Metro', 'Gratis', 'Watsons', 'Rossmann', 'Trendyol', 'Hepsiburada',
]

const today = () => new Date().toISOString().slice(0, 10)

function NewPricePage() {
    const { showToast } = useToast()
    const navigate = useNavigate()

    const [productName, setProductName] = useState('')
    const [price, setPrice] = useState('')
    const [storeName, setStoreName] = useState('')
    const [city, setCity] = useState('')
    const [seenOn, setSeenOn] = useState(today())
    const [note, setNote] = useState('')
    const [imageFile, setImageFile] = useState<File | null>(null)
    const [preview, setPreview] = useState<string | null>(null)
    const [posting, setPosting] = useState(false)

    useEffect(() => {
        return () => {
            if (preview) URL.revokeObjectURL(preview)
        }
    }, [preview])

    const parsedPrice = parseFloat(price.replace(',', '.'))
    const priceValid = !isNaN(parsedPrice) && parsedPrice > 0
    const canSubmit =
        productName.trim().length >= 2 && storeName.trim().length >= 2 && priceValid && !posting

    const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return

        try {
            const converted = await convertIfHeic(file)
            const resized = await resizeImage(converted, 1200)
            if (preview) URL.revokeObjectURL(preview)
            setImageFile(resized)
            setPreview(URL.createObjectURL(resized))
        } catch {
            showToast('Fotoğraf işlenemedi, başka bir fotoğraf dene.', 'error')
        }
    }

    const removeImage = () => {
        if (preview) URL.revokeObjectURL(preview)
        setImageFile(null)
        setPreview(null)
    }

    // Anonim gönderilerle aynı mantık: klasör adında kullanıcı kimliği yok
    const uploadImage = async (file: File): Promise<string | null> => {
        const fileExt = file.name.split('.').pop()
        const filePath = `anon/${crypto.randomUUID()}/${Date.now()}.${fileExt}`

        const { error } = await supabase.storage.from('post-images').upload(filePath, file)
        if (error) return null

        const { data } = supabase.storage.from('post-images').getPublicUrl(filePath)
        return data.publicUrl
    }

    const handleSubmit = async () => {
        if (!canSubmit) return
        setPosting(true)

        let imageUrl: string | null = null
        if (imageFile) {
            imageUrl = await uploadImage(imageFile)
            if (!imageUrl) {
                showToast('Fotoğraf yüklenemedi, lütfen tekrar dene.', 'error')
                setPosting(false)
                return
            }
        }

        const { error } = await supabase.rpc('create_price_report', {
            p_product_name: productName.trim(),
            p_price: parsedPrice,
            p_store_name: storeName.trim(),
            p_city: city.trim() || null,
            p_note: note.trim() || null,
            p_image_url: imageUrl,
            p_seen_on: seenOn || today(),
        })

        if (error) {
            const limit = error.message?.includes('sınır')
            showToast(
                limit ? 'Bugünlük paylaşım sınırına ulaştın.' : 'Fiyat paylaşılamadı, lütfen tekrar dene.',
                'error'
            )
            setPosting(false)
            return
        }

        showToast('Fiyat paylaşıldı, teşekkürler! 💛', 'success')
        navigate('/ne-nerede-ne-kadar')
    }

    const input =
        'w-full bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 text-sm text-ink placeholder-gray-500 focus:outline-none focus:border-purple-500'
    const label = 'block text-gray-300 text-sm font-bold mb-1.5'

    return (
        <div className="min-h-screen md:border-x border-gray-800">
            <Seo title="Fiyat ekle - Flock" noindex />

            <div className="sticky top-0 z-10 bg-gray-950/85 backdrop-blur border-b border-gray-800 px-4 py-3 flex items-center gap-3">
                <button
                    onClick={() => navigate(-1)}
                    className="text-gray-400 hover:text-ink transition"
                    aria-label="Geri"
                >
                    <ArrowLeft size={22} />
                </button>
                <h1 className="text-ink font-bold text-lg">Fiyat ekle</h1>
            </div>

            <div className="p-4 space-y-5">
                <p className="text-gray-400 text-sm bg-gray-900 border border-gray-800 rounded-2xl p-4">
                    🕵️ Fiyatı kimin paylaştığı <strong className="text-ink">kimseye gösterilmez</strong>. Gördüğün
                    fiyatı yaz, başkaları fazla ödemesin.
                </p>

                <div>
                    <label className={label}>Ürün adı *</label>
                    <input
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                        maxLength={120}
                        placeholder="ör. Çikolatalı şekerleme 100 g"
                        className={input}
                    />
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className={label}>Fiyat (TL) *</label>
                        <input
                            value={price}
                            onChange={(e) => setPrice(e.target.value)}
                            inputMode="decimal"
                            placeholder="27,50"
                            className={input}
                        />
                    </div>
                    <div>
                        <label className={label}>Gördüğün tarih</label>
                        <input
                            type="date"
                            value={seenOn}
                            max={today()}
                            onChange={(e) => setSeenOn(e.target.value)}
                            className={input}
                        />
                    </div>
                </div>

                <div>
                    <label className={label}>Market / mağaza *</label>
                    <input
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        maxLength={80}
                        list="store-suggestions"
                        placeholder="ör. A101"
                        className={input}
                    />
                    <datalist id="store-suggestions">
                        {STORE_SUGGESTIONS.map((s) => (
                            <option key={s} value={s} />
                        ))}
                    </datalist>
                </div>

                <div>
                    <label className={label}>Şehir / ilçe (isteğe bağlı)</label>
                    <input
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        maxLength={60}
                        placeholder="ör. Mersin"
                        className={input}
                    />
                </div>

                <div>
                    <label className={label}>Not (isteğe bağlı)</label>
                    <textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        maxLength={300}
                        rows={3}
                        placeholder="ör. Aynı ürün BİM'de çok daha ucuzdu"
                        className={input}
                    />
                </div>

                <div>
                    <label className={label}>Ürün fotoğrafı (isteğe bağlı)</label>

                    {preview ? (
                        <div className="relative w-40 h-40 rounded-2xl overflow-hidden border border-gray-800">
                            <img src={preview} alt="Seçilen fotoğraf" className="w-full h-full object-cover" />
                            <button
                                onClick={removeImage}
                                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center"
                                aria-label="Fotoğrafı kaldır"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    ) : (
                        <label className="w-40 h-40 rounded-2xl border border-dashed border-gray-700 hover:border-purple-500 text-gray-400 flex flex-col items-center justify-center gap-2 cursor-pointer transition">
                            <ImagePlus size={28} />
                            <span className="text-xs font-medium">Fotoğraf ekle</span>
                            <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
                        </label>
                    )}
                </div>

                <button
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:hover:bg-purple-600 text-white font-bold rounded-full py-3 transition"
                >
                    {posting ? 'Paylaşılıyor...' : 'Fiyatı paylaş'}
                </button>
            </div>
        </div>
    )
}

export default NewPricePage