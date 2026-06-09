import React, { useState, useEffect, useRef } from 'react';
import styles from './ConfirmButton.module.css';

const ConfirmButton = ({ 
  onConfirm, 
  children, 
  confirmText = "CONFIRM?",
  className = "",
  confirmClass = "",
  disabled = false,
  ...props
}) => {
  const [isConfirming, setIsConfirming] = useState(false);
  const buttonRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (buttonRef.current && !buttonRef.current.contains(e.target)) {
        setIsConfirming(false);
      }
    };
    if (isConfirming) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isConfirming]);

  const handleClick = (e) => {
    if (disabled) return;
    
    if (!isConfirming) {
      setIsConfirming(true);
    } else {
      setIsConfirming(false);
      if (onConfirm) onConfirm(e);
    }
  };

  return (
    <button
      ref={buttonRef}
      className={`${className} ${isConfirming ? (confirmClass || styles.defaultConfirm) : ''}`}
      onClick={handleClick}
      disabled={disabled}
      {...props}
    >
      {isConfirming ? confirmText : children}
    </button>
  );
};

export default ConfirmButton;
