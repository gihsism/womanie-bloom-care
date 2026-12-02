import { useNavigate } from 'react-router-dom';
import NewsletterForm from '@/components/NewsletterForm';

/** showNewsletter: false on a page that has its own sign-up box (the blog), so the form isn't there twice. */
const Footer = ({ showNewsletter = true }: { showNewsletter?: boolean }) => {
  const navigate = useNavigate();

  const footerLinks = {
    Company: [
      { label: 'About', href: '/about' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'For Patients', href: '/for-patients' },
      { label: 'For Doctors', href: '/for-doctors' },
    ],
    Product: [
      { label: 'Features', href: '/product' },
      { label: 'Ask about results', href: '/product' },
      { label: 'Install App', href: '/install' },
      { label: 'Community', href: '/community' },
    ],
    Resources: [
      { label: 'Blog', href: '/blog' },
      // Was 'Health Statistics' (/health-statistics): that is her own
      // logged-in summary, so a visitor clicking it from the public
      // footer was bounced to the login page.
      { label: 'Research library', href: '/library' },
    ],
    Legal: [
      { label: 'Privacy Policy', href: '/dashboard/privacy' },
      { label: 'Terms of Service', href: '/dashboard/terms' },
    ],
  };


  return (
    <footer className="bg-muted/30 border-t border-border">
      <div className="container mx-auto px-4 py-12 lg:py-16">
        {/* Newsletter */}
        {showNewsletter && (
        <div className="mb-12 pb-12 border-b border-border">
          <div className="max-w-2xl mx-auto text-center">
            <h3 className="text-2xl font-bold mb-2">Email updates</h3>
            <p className="text-muted-foreground mb-6">
              Short notes on women's health and on what we have added to the app
            </p>
            <NewsletterForm />
          </div>
        </div>
        )}

        {/* Links */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-12">
          {Object.entries(footerLinks).map(([category, links]) => (
            <div key={category}>
              <h4 className="font-semibold mb-4">{category}</h4>
              <ul className="space-y-2">
                {links.map((link) => (
                  <li key={link.label}>
                    <button
                      onClick={() => navigate(link.href)}
                      className="text-sm text-muted-foreground hover:text-primary transition-colors"
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 pt-8 border-t border-border">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/')}
              className="text-xl font-bold text-primary hover:opacity-80 transition-opacity"
            >
              Womanie
            </button>
            <span className="text-sm text-muted-foreground">
              © {new Date().getFullYear()} All rights reserved
            </span>
          </div>

        </div>
      </div>
    </footer>
  );
};

export default Footer;
