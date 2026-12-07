'use client';


import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Project } from '@/lib/types';
import CategoryFilterBar from './CategoryFilterBar';
import styles from './WorkFilterGrid.module.css';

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
        {filteredProjects.map((project) => (
          <Link
            key={project.id}
            href={`/work/${project.slug}`}
            className={`group block min-w-0 ${styles.card}`}
          >
            <div className={styles.artwork}>
              <Image
                src={project.coverImage}
                alt={project.title}
                fill
                sizes="(max-width: 767px) 78vw, (max-width: 1023px) 50vw, (max-width: 1280px) 33vw, 400px"
                className={styles.cover}
              />
            </div>
            <div className={styles.imageSpace} aria-hidden="true" />
            <div className={styles.content}>
              <h3 className={styles.title}>{project.title}</h3>
              <div className={styles.tags}>
                <span className={styles.tag}>{project.category}</span>
                {project.isConcept && <span className={styles.tag}>Concept</span>}
              </div>
            </div>
          </Link>
        ))}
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
