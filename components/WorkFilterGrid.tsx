'use client';


import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Project } from '@/lib/types';
import CategoryFilterBar from './CategoryFilterBar';

interface WorkFilterGridProps {
  initialProjects: Project[];
  initialCategory?: string;
}

export default function WorkFilterGrid({ initialProjects, initialCategory = 'All' }: WorkFilterGridProps) {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategory);

  const categories: Array<{ id: string; label: string }> = [
    { id: 'All', label: 'All Projects' },
    { id: 'Websites', label: 'Websites & Portals' },
    { id: 'UI/UX Design', label: 'UI/UX & Mobile Apps' },
    { id: 'Social Content', label: 'Social Content & Video' },
    { id: 'Combined Projects', label: 'Combined Launch' },
  ];

  const filteredProjects = activeCategory === 'All'
    ? initialProjects
    : initialProjects.filter((p) => {
        if (activeCategory === 'Websites') return p.category === 'Websites' || p.category === 'Web Design';
        if (activeCategory === 'UI/UX Design') return p.category === 'UI/UX Design' || p.category === 'Mobile Apps';
        if (activeCategory === 'Social Content') return p.category === 'Social Content';
        if (activeCategory === 'Combined Projects') return p.category === 'Combined Projects';
        return p.category === activeCategory;
      });

  return (
    <div className="space-y-8 sm:space-y-10">
      <CategoryFilterBar
        label="Filter by project type"
        options={categories}
        value={activeCategory}
        onChange={setActiveCategory}
        resultCount={filteredProjects.length}
        resultNoun="project"
      />

      <div className="mobile-card-rail grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch">
        {filteredProjects.map((project, index) => {
          const publishedDate = new Date(project.publishedAt);
          const dateLabel = Number.isNaN(publishedDate.getTime())
            ? ''
            : publishedDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

          return (
            <Link
              key={project.id}
              href={`/work/${project.slug}`}
              className="group block min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5722] focus-visible:ring-offset-4"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md">
                <Image
                  src={project.coverImage}
                  alt={project.title}
                  fill
                  sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                  className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
                />
                <div className="absolute left-4 top-4 max-w-[calc(100%-2rem)] rounded-lg border border-white/20 bg-[#181818]/80 px-3 py-2 text-xs font-medium text-white backdrop-blur-sm sm:left-5 sm:top-5 sm:px-4 sm:py-2.5 sm:text-sm">
                  {String(index + 1).padStart(2, '0')} / {project.category}
                </div>
                {project.isConcept && <span className="absolute bottom-4 right-4 rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">Concept</span>}
              </div>
              <div className="mt-4 flex items-start justify-between gap-3">
                <h3 className="min-w-0 text-lg font-semibold leading-snug text-ink sm:text-xl">{project.title}</h3>
                <ArrowUpRight className="mt-0.5 h-5 w-5 shrink-0 text-ink transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
              </div>
              <p className="mt-1 font-serif text-base italic text-slate-500 sm:text-lg">
                {project.category}{dateLabel && <> · {dateLabel}</>}{project.isConcept && <> · Concept</>}
              </p>
            </Link>
          );
        })}
      </div>

      {/* Empty State fallback */}
      {filteredProjects.length === 0 && (
        <div className="text-center py-16 bg-slate-50 rounded-3xl border border-slate-200 p-8">
          <p className="text-slate-500 text-sm font-medium">
            No projects currently matching this filter. Select &quot;All Projects&quot; to browse all case studies.
          </p>
        </div>
      )}

    </div>
  );
}
