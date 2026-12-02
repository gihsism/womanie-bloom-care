import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { usePublicPageMeta } from '@/hooks/usePublicPageMeta';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';

const Blog = () => {
  usePublicPageMeta('/blog');

  // Research round 23 (2026-12-02): the cards used to be teasers for
  // articles that did not exist, signed with invented doctors' names, dates
  // and reading times, with dead "Read more", category and "Load more"
  // buttons. No articles are written here: each card now opens the
  // research-library summaries (with their sources) for that topic.
  const topics = [
    {
      title: 'Your menstrual cycle and cycle tracking',
      excerpt: 'Research summaries on how the cycle works and on tracking it, including fertility awareness.',
      category: 'Cycle Health',
      topic: 'cycle-tracking',
    },
    {
      title: 'Ovulation tests and timing',
      excerpt: 'Research summaries on ovulation tests and the fertile days.',
      category: 'Fertility',
      topic: 'ovulation-tests',
    },
    {
      title: 'PCOS: symptoms, diagnosis and treatment',
      excerpt: 'Guidelines and reviews on polycystic ovary syndrome, including the 2023 international guideline.',
      category: 'Conditions',
      topic: 'pcos',
    },
    {
      title: 'Healthy weight and diet',
      excerpt: 'Research summaries on diet and weight in women.',
      category: 'Nutrition',
      topic: 'weight-diet',
    },
    {
      title: 'Perimenopause: what changes',
      excerpt: 'Research summaries on perimenopause, its symptoms and how it is diagnosed.',
      category: 'Menopause',
      topic: 'perimenopause',
    },
    {
      title: 'Mood and your cycle: PMS and PMDD',
      excerpt: 'Research summaries on premenstrual symptoms and premenstrual dysphoric disorder.',
      category: 'Mental Health',
      topic: 'pms-pmdd',
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="py-16 lg:py-24 pt-32 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto">
            <h1 className="text-4xl lg:text-6xl font-bold mb-6">
              Women's Health Blog
            </h1>
            <p className="text-xl text-muted-foreground">
              Plain explanations of tests, symptoms and treatments, with the
              sources we used.
            </p>
          </div>
        </div>
      </section>

      {/* Articles Grid */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {topics.map((t) => (
              <Card key={t.topic} className="overflow-hidden flex flex-col">
                <div className="p-6 flex-1 flex flex-col">
                  <div className="text-sm text-primary font-medium mb-3">{t.category}</div>
                  <h3 className="text-xl font-semibold mb-3 line-clamp-2">{t.title}</h3>
                  <p className="text-muted-foreground mb-4 line-clamp-3 flex-1">{t.excerpt}</p>
                  <Button asChild className="w-full mt-4 gap-2">
                    <Link to={`/library?stage=all&topic=${t.topic}`}>
                      See the research summaries
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Newsletter */}
      <section className="py-16 bg-muted/30">
        <div className="container mx-auto px-4">
          <Card className="p-8 max-w-2xl mx-auto text-center">
            <h2 className="text-3xl font-bold mb-4">Weekly email</h2>
            <p className="text-muted-foreground mb-6">
              One email a week with the newest articles. Unsubscribe in one click.
            </p>
            <div className="flex gap-2 max-w-md mx-auto">
              <input
                type="email"
                placeholder="Enter your email"
                className="flex-1 px-4 py-2 rounded-md border border-input bg-background"
              />
              <Button>Subscribe</Button>
            </div>
          </Card>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Blog;
