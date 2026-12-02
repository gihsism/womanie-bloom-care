import { Card } from '@/components/ui/card';
import { Heart, Target, Users, Award, Shield } from 'lucide-react';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
// Shown as 96 px circles: 3x-size WebP copies (the originals were up to 1.1 MB).
import alenaPhoto from '@/assets/alena-photo.webp';
import marinaPhoto from '@/assets/marina-photo.webp';
import johnPhoto from '@/assets/john-photo.webp';
import { usePublicPageMeta } from '@/hooks/usePublicPageMeta';

const About = () => {
  usePublicPageMeta('/about');

  const values = [
    {
      icon: Heart,
      title: 'Empathy First',
      description: 'We understand the unique challenges women face and design our platform with compassion and care.',
    },
    {
      icon: Shield,
      title: 'Privacy & Security',
      description: 'Your data is encrypted in transit and at rest. We never sell it, and you can delete it any time.',
    },
    {
      icon: Users,
      title: 'Community Driven',
      description: 'We listen to our users and continuously improve based on your feedback and needs.',
    },
    {
      icon: Award,
      title: 'Evidence-Based',
      description: 'Our health guidance follows published clinical sources, and we name them where it matters.',
    },
  ];

  const stats = [
    { number: '8', label: 'Life Stages Supported' },
    { number: '40+', label: 'Pregnancy Weeks Tracked' },
    { number: '4', label: 'AI Models Available' },
    { number: '100%', label: 'Data Encrypted' },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="py-16 lg:py-24 pt-32">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h1 className="text-4xl lg:text-6xl font-bold mb-6">
              Built by women who needed it
            </h1>
            <p className="text-xl text-muted-foreground">
              Womanie started with a folder of lab results nobody explained. We are building
              the app we wanted then: one place for your records, your stage and your questions.
            </p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
            {stats.map((stat) => (
              <Card key={stat.label} className="p-6 text-center">
                <div className="text-3xl lg:text-4xl font-bold text-primary mb-2">{stat.number}</div>
                <div className="text-muted-foreground">{stat.label}</div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Our Story */}
      <section className="py-16 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto">
            <h2 className="text-3xl lg:text-4xl font-bold mb-8">Our Story</h2>
            <div className="space-y-4 text-lg text-muted-foreground">
              <p>
                Womanie was born from deeply personal experiences. Our founders—a patient who spent years navigating 
                the complexities of women's healthcare, a gynecologist who walked the same fertility journey with her 
                patients, and a tech entrepreneur who saw the gap between healthcare and technology.
              </p>
              <p>
                We noticed a gap in the market: while there were plenty of period trackers, fertility apps, and
                pregnancy monitors, there wasn't a unified platform that supported women through every step of
                their medical experience—whether it's finding the right doctor, navigating fertility treatments,
                starting their sexual life and choosing contraception, managing menopause, or handling any health
                concern in between.
              </p>
              <p>
              Today, Womanie brings together AI that explains your results, doctors you can book, and a
              community to provide truly personalized health insights. We're finalizing our platform and 
              can't wait to welcome women worldwide very soon.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Meet the Founders */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <h2 className="text-3xl lg:text-4xl font-bold text-center mb-4">Meet the Founders</h2>
          <p className="text-center text-muted-foreground max-w-2xl mx-auto mb-12">
            Three people united by a shared mission: to transform women's healthcare through technology, 
            empathy, and medical expertise.
          </p>
          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {/* Alena */}
            <Card className="p-8 text-center hover:shadow-lg transition-shadow">
              <img 
                src={alenaPhoto}
                width={96}
                height={96}
                loading="lazy"
                decoding="async"
                alt="Alena - CEO & Co-Founder" 
                className="w-24 h-24 mx-auto mb-6 rounded-full object-cover object-top"
              />
              <h3 className="text-xl font-bold mb-1">Alena</h3>
              <p className="text-primary font-semibold mb-4">CEO & Co-Founder</p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Former Senior Manager at a Big-4 firm, ACCA qualified and experienced in audit and 
                technical accounting. After years navigating gynecologists, urologists, and fertility clinics 
                across multiple countries—facing miscarriages, operations, unexplained diagnoses, repeating 
                her story, and losing documents—Alena's painful journey became the catalyst for building Womanie.
              </p>
            </Card>

            {/* Marina */}
            <Card className="p-8 text-center hover:shadow-lg transition-shadow">
              <img 
                src={marinaPhoto}
                width={96}
                height={96}
                loading="lazy"
                decoding="async"
                alt="Marina - CMO & Co-Founder" 
                className="w-24 h-24 mx-auto mb-6 rounded-full object-cover object-top"
              />
              <h3 className="text-xl font-bold mb-1">Marina</h3>
              <p className="text-secondary font-semibold mb-4">CMO & Co-Founder</p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Practicing gynecologist in Zurich with over 15 years of experience, having helped hundreds 
                of women through their health journeys. Marina's understanding of women's health is both 
                professional and personal—she went through her own fertility challenges before successfully 
                giving birth to her baby boy. She ensures every feature is medically sound and truly helpful.
              </p>
            </Card>

            {/* John */}
            <Card className="p-8 text-center hover:shadow-lg transition-shadow">
              <img 
                src={johnPhoto}
                width={96}
                height={96}
                loading="lazy"
                decoding="async"
                alt="John - CTO & Co-Founder" 
                className="w-24 h-24 mx-auto mb-6 rounded-full object-cover object-top"
              />
              <h3 className="text-xl font-bold mb-1">John</h3>
              <p className="text-primary font-semibold mb-4">CTO & Co-Founder</p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Serial entrepreneur bridging IT and healthcare, with an impressive track record spanning Roche, Oxford University, 
                NHS, and businesses across the globe. John brings world-class technical expertise and a 
                deep understanding of healthcare systems to build technology that truly serves patients 
                and providers alike.
              </p>
            </Card>
          </div>
        </div>
      </section>

      {/* Our Values */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <h2 className="text-3xl lg:text-4xl font-bold text-center mb-12">Our Values</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {values.map((value) => (
              <Card key={value.title} className="p-6 text-center">
                <value.icon className="h-12 w-12 text-primary mx-auto mb-4" />
                <h3 className="text-xl font-semibold mb-3">{value.title}</h3>
                <p className="text-muted-foreground">{value.description}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Mission */}
      <section className="py-16 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center">
            <Target className="h-16 w-16 text-primary mx-auto mb-6" />
            <h2 className="text-3xl lg:text-4xl font-bold mb-6">Our Mission</h2>
            <p className="text-xl text-muted-foreground">
              To democratize access to personalized women's healthcare by combining AI technology,
              medical expertise, and community support—making quality health insights and care
              available to every woman, everywhere.
            </p>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default About;
