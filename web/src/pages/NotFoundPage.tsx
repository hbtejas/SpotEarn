import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function NotFoundPage() {
  return <div className="mx-auto max-w-xl py-20 text-center"><p className="text-sm font-bold text-primary">404</p><h1 className="mt-2 text-3xl font-extrabold">Page not found</h1><p className="mt-3 text-sm text-muted-foreground">That SpotEarn page does not exist.</p><Link to="/" className="mt-6 inline-block"><Button>Back to home</Button></Link></div>;
}
