interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export default function Card({ children, className = '', onClick }: CardProps) {
  return (
    <div
      className={`bg-[#FFFDFB] rounded-2xl shadow-[0_1px_3px_rgba(255,138,107,0.06),0_4px_12px_rgba(255,138,107,0.06)] border border-[rgba(255,138,107,0.06)] p-4 card-texture ${onClick ? 'cursor-pointer active:scale-[0.98] transition-transform' : ''} ${className}`}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
