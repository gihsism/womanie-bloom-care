import { usePageTitle } from '@/hooks/usePageTitle';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Home, ArrowLeft, Calendar, MessageSquare, FileText, Heart } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

const suggestions = [
  { icon: Home, label: 'Homepage', path: '/', description: 'Back to the main site' },
  { icon: Calendar, label: 'Home', path: '/dashboard', description: 'Your health today', auth: true },
  { icon: MessageSquare, label: 'Ask AI', path: '/dashboard/ai-doctor', description: 'Ask a health question', auth: true },
  { icon: FileText, label: 'Records', path: '/dashboard/medical-history', description: 'Your results and documents', auth: true },
];

const NotFound = () => {
  usePageTitle('Page not found');
  const navigate = useNavigate();
  const { user } = useAuth();

  const visibleSuggestions = suggestions.filter(s => !s.auth || user);

  return (
    // data-hide-install-banner: on phones the install banner sat over
    // "Go back"; this page opts out so the way out is always visible.
    <div className="min-h-screen bg-background flex flex-col" data-hide-install-banner>
      <div className="p-4 flex justify-center border-b border-border">
        <button type="button" onClick={() => { window.location.href = '/'; }} className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </button>
      </div>
      <div className="flex-1 flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="space-y-3">
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            <Heart className="h-10 w-10 text-primary" />
          </div>
          <h1 className="text-6xl font-bold text-primary">404</h1>
          <p className="text-lg font-semibold text-foreground">Page not found</p>
          <p className="text-sm text-muted-foreground">
            The page you're looking for doesn't exist or has been moved.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(user ? '/dashboard' : '/'))}
          className="gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Go back
        </Button>

        <div className="space-y-2">
          {visibleSuggestions.map((s) => (
            <Link key={s.path} to={s.path} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
              <Card className="p-3 flex items-center gap-3 cursor-pointer hover:bg-muted/50 transition-colors">
                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <s.icon className="h-4 w-4 text-primary" aria-hidden="true" />
                </div>
                <div className="text-left flex-1">
                  <p className="text-sm font-semibold">{s.label}</p>
                  <p className="text-xs text-muted-foreground">{s.description}</p>
                </div>
              </Card>
            </Link>
          ))}
        </div>

      </div>
      </div>
    </div>
  );
};

export default NotFound;
