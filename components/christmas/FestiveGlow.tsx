import styles from './Christmas.module.css';

export default function FestiveGlow() {
  return (
    <div className={styles.atmosphere} aria-hidden="true">
      <div className={styles.lavenderGlow} />
      <div className={styles.iceGlow} />
      <span className={`${styles.sparkle} ${styles.sparkleOne}`} />
      <span className={`${styles.sparkle} ${styles.sparkleTwo}`} />
      <span className={`${styles.sparkle} ${styles.sparkleThree}`} />
    </div>
  );
}
