import { Link, useNavigate } from 'react-router-dom';
import { usePublicPageMeta } from '@/hooks/usePublicPageMeta';
import { User, Stethoscope, ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui/card';

const SelectUserType = () => {
  const navigate = useNavigate();
  usePublicPageMeta('/auth/select-type');

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Navigation */}
      <div className="p-4 flex items-center justify-between">
        <button
          onClick={() => navigate('/')}
          className="tap-target flex items-center gap-2 text-foreground hover:text-primary"
          aria-label="Go back"
        >
          <ArrowLeft className="h-5 w-5" />
          <span className="text-sm">Back</span>
        </button>
        <a href="/" onClick={(e) => { e.preventDefault(); window.location.href = '/'; }} className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </a>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="w-full max-w-4xl">
          {/* Logo */}
          <div className="text-center mb-8">
            <a href="/" onClick={(e) => { e.preventDefault(); window.location.href = '/'; }} className="text-4xl font-bold text-primary hover:opacity-80 transition-opacity">Womanie</a>
          </div>

          {/* Heading */}
          <div className="text-center mb-12">
            <h1 className="text-3xl lg:text-4xl font-bold mb-3">Welcome to Womanie</h1>
            <p className="text-lg text-muted-foreground">How will you use the app?</p>
          </div>

          {/* Selection Cards */}
          <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
            {/* Patient Card */}
            <Link to="/auth/signup" className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <Card
              className="p-8 cursor-pointer transition-all duration-300 hover:shadow-lg hover:-translate-y-1 hover:border-primary/50 group"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                  <User className="h-10 w-10 text-primary" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold mb-2">Patient</h2>
                  <p className="text-muted-foreground">
                    Track your cycle or pregnancy, keep your lab results, and book doctors
                  </p>
                </div>
              </div>
            </Card>
            </Link>

            {/* Healthcare Provider Card */}
            <Link to="/auth/doctor-signup" className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <Card
              className="p-8 cursor-pointer transition-all duration-300 hover:shadow-lg hover:-translate-y-1 hover:border-secondary/50 group"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-20 h-20 rounded-full bg-secondary/10 flex items-center justify-center group-hover:bg-secondary/20 transition-colors">
                  <Stethoscope className="h-10 w-10 text-secondary" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold mb-2">Healthcare Provider</h2>
                  <p className="text-muted-foreground">
                    See shared patient records and manage your bookings
                  </p>
                </div>
              </div>
            </Card>
            </Link>
          </div>

          {/* Already-have-an-account row — both audiences land on the
              same screen, so we have to surface both login paths. */}
          <div className="text-center mt-8 text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link
              to="/auth/login"
              className="text-primary hover:underline font-medium"
            >
              Patient login
            </Link>
            {' · '}
            <Link
              to="/auth/doctor-login"
              className="text-primary hover:underline font-medium"
            >
              Doctor login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SelectUserType;
