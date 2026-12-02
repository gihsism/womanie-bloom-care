import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';

// The email sign-up form, shared by the footer and the blog page. It saves
// the address with /api/newsletter/subscribe (single opt-in, table
// newsletter_subscribers). No newsletter is sent yet and there is no
// unsubscribe link yet, so the wording around it promises no schedule and no
// "newest articles": only occasional short notes.

export default function NewsletterForm({ inputClassName = '' }: { inputClassName?: string }) {
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast({ variant: 'destructive', title: 'Invalid email', description: 'Please enter a valid email address.' });
      return;
    }
    setSubscribing(true);
    try {
      const resp = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!resp.ok) throw new Error(`subscribe failed (${resp.status})`);
      toast({ title: 'You are subscribed', description: 'Thank you. Expect an email now and then, not every day.' });
      setEmail('');
    } catch {
      toast({ variant: 'destructive', title: 'Something went wrong', description: 'Could not subscribe right now — please try again later.' });
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <form onSubmit={handleSubscribe} className="flex gap-2 max-w-md mx-auto">
      <Input
        type="email"
        placeholder="Enter your email"
        className={`flex-1 ${inputClassName}`.trim()}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        aria-label="Email address for newsletter"
      />
      <Button type="submit" disabled={subscribing}>{subscribing ? 'Subscribing…' : 'Subscribe'}</Button>
    </form>
  );
}
