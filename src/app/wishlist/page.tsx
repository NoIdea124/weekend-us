'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import BottomNav from '@/components/layout/BottomNav';
import MapModal from '@/components/ui/MapModal';

interface WishlistItem {
  id: string;
  poi_name: string;
  poi_address: string | null;
  poi_lng: number | null;
  poi_lat: number | null;
  poi_rating: number | null;
  note: string | null;
  added_by_name: string;
  created_at: string;
}

export default function WishlistPage() {
  const { token } = useAuth();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [mapPoi, setMapPoi] = useState<WishlistItem | null>(null);

  const fetchItems = useCallback(async () => {
    try {
      const res = await fetch('/api/wishlist', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setItems(data.items || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) fetchItems();
  }, [token, fetchItems]);

  async function handleAdd() {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/wishlist', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          poi_name: name.trim(),
          poi_address: address.trim() || null,
          note: note.trim() || null,
        }),
      });
      const data = await res.json();
      if (data.success && data.item) {
        setItems(prev => [data.item, ...prev]);
        setName('');
        setAddress('');
        setNote('');
        setShowForm(false);
      } else if (data.error) {
        alert(data.error);
      }
    } catch {
      // ignore
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch('/api/wishlist', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        setItems(prev => prev.filter(i => i.id !== id));
      }
    } catch {
      // ignore
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF8F5] pb-24">
      <PageHeader
        title="心愿清单"
        right={
          <button
            onClick={() => setShowForm(!showForm)}
            className="text-sm font-medium text-[#FF8A6B] active:opacity-70 whitespace-nowrap"
          >
            {showForm ? '取消' : '+ 添加'}
          </button>
        }
      />

      <div className="px-4 py-4 space-y-3">
        {/* Add form */}
        {showForm && (
          <Card>
            <div className="space-y-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="地点名称（必填）"
                className="w-full bg-[#FFF8F5] rounded-xl px-3 py-2.5 text-sm text-[#2D2A26] placeholder:text-[#D4CFC9] outline-none"
              />
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="地址（选填）"
                className="w-full bg-[#FFF8F5] rounded-xl px-3 py-2.5 text-sm text-[#2D2A26] placeholder:text-[#D4CFC9] outline-none"
              />
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="备注，例如：朋友推荐的（选填）"
                className="w-full bg-[#FFF8F5] rounded-xl px-3 py-2.5 text-sm text-[#2D2A26] placeholder:text-[#D4CFC9] outline-none"
              />
              <button
                onClick={handleAdd}
                disabled={!name.trim() || submitting}
                className="w-full py-2.5 rounded-xl text-sm font-medium text-white bg-[#FF8A6B] disabled:opacity-50 active:opacity-80 transition-opacity"
              >
                {submitting ? '添加中...' : '加入心愿清单'}
              </button>
            </div>
          </Card>
        )}

        {/* List */}
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-16">
            <span className="text-4xl block mb-3">&#10084;&#65039;</span>
            <p className="text-sm text-[#A8A29E]">还没有心愿</p>
            <p className="text-xs text-[#D4CFC9] mt-1">在方案详情中收藏，或点右上角手动添加</p>
          </div>
        ) : (
          items.map((item) => (
            <Card key={item.id}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-semibold text-[#2D2A26] truncate">{item.poi_name}</span>
                    {item.poi_rating ? (
                      <span className="text-xs text-[#FF8A6B] shrink-0">{item.poi_rating}分</span>
                    ) : null}
                  </div>
                  {item.poi_address && (
                    <p className="text-xs text-[#A8A29E] truncate mb-1">{item.poi_address}</p>
                  )}
                  {item.note && (
                    <p className="text-xs text-[#6B6560] mb-1">"{item.note}"</p>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#D4CFC9]">{item.added_by_name} 添加</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 shrink-0">
                  {(item.poi_lng || item.poi_address) && (
                    <button
                      onClick={() => setMapPoi(item)}
                      className="text-xs text-[#FF8A6B] px-2 py-1 rounded-lg bg-[#FFF0EB] active:bg-[#FFE0D6]"
                    >
                      地图
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(item.id)}
                    disabled={deletingId === item.id}
                    className="text-xs text-[#A8A29E] px-2 py-1 rounded-lg bg-[#F5F1EE] active:bg-[#EDE8E4]"
                  >
                    {deletingId === item.id ? '...' : '移除'}
                  </button>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {mapPoi && (
        <MapModal
          name={mapPoi.poi_name}
          address={mapPoi.poi_address || undefined}
          lng={mapPoi.poi_lng || undefined}
          lat={mapPoi.poi_lat || undefined}
          onClose={() => setMapPoi(null)}
        />
      )}

      <BottomNav />
    </div>
  );
}
