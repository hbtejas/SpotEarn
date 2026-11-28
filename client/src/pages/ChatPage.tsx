import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Send } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../store/auth';
import { useI18n } from '../lib/i18n';
import { connectSocket, getSocket, useSocketEvent } from '../lib/socket';
import { Button, Card, Input, Spinner } from '../components/ui';
import type { Message } from '../lib/types';

export default function ChatPage() {
  const { bookingId = '' } = useParams();
  const { t } = useI18n();
  const me = useAuth((s) => s.user);
  const token = useAuth((s) => s.token);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['messages', bookingId],
    queryFn: async () => (await api.get(`/bookings/${bookingId}/messages`)).data,
    enabled: !!bookingId,
  });

  useEffect(() => {
    if (!token) return;
    connectSocket(token);
    getSocket()?.emit('join-booking', bookingId);
  }, [bookingId, token]);

  useSocketEvent<any>('new_message', (m) => {
    if (String(m?.bookingId) === bookingId) qc.invalidateQueries({ queryKey: ['messages', bookingId] });
    else qc.invalidateQueries({ queryKey: ['messages', bookingId] });
  });
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [data]);

  const messages: Message[] = data?.messages || [];

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      await api.post(`/bookings/${bookingId}/messages`, { text: text.trim() });
      setText('');
      qc.invalidateQueries({ queryKey: ['messages', bookingId] });
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setSending(false); }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-150px)] max-w-2xl flex-col">
      <div className="mb-4 flex items-center gap-2">
        <button onClick={() => navigate(`/app/booking/${bookingId}`)} className="flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('back')}</button>
        <div className="ml-auto text-[11px] text-ink-2">Booking chat · live</div>
      </div>
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="border-b border-line p-4"><p className="font-display font-bold">Chat</p><p className="mt-1 text-[11px] text-ink-2">Entry instructions and changes stay here.</p></div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {isLoading && <div className="flex justify-center py-10"><Spinner /></div>}
          {!isLoading && messages.length === 0 && <p className="py-12 text-center text-[15px] text-ink-2">Say hello. Messages are only visible to you and the other party.</p>}
          {messages.map((m) => {
            const sender = typeof m.senderId === 'object' ? m.senderId : { _id: m.senderId, name: 'User' };
            const mine = sender._id === me?._id;
            return (
              <div key={m._id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-[13px] ${mine ? 'bg-black text-on-dark' : 'border border-line bg-surface text-black'}`}>
                  {!mine && <p className="mb-1 text-[10px] font-bold text-ink-2">{sender.name}</p>}
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  <p className={`mt-1 text-right text-[9px] ${mine ? 'text-on-dark/60' : 'text-ink-2'}`}>{new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            );
          })}
          <div ref={bottom} />
        </div>
        <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…" maxLength={1000} aria-label="Message" />
          <Button type="submit" disabled={sending || !text.trim()} className="shrink-0 px-4" aria-label="Send message"><Send size={18} aria-hidden="true" /></Button>
        </form>
      </Card>
    </div>
  );
}
