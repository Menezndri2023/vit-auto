import Ico from "../Icone/Ico";
import React from "react";
import { useToast } from "../../context/ToastContext";
import styles from "./Toast.module.css";

const Toast = ({ id, message, type, onRemove }) => {
  React.useEffect(() => {
    const timer = setTimeout(() => onRemove(id), 3000);
    return () => clearTimeout(timer);
  }, [id, onRemove]);

  return (
    <div className={`${styles.toast} ${styles[type]}`}>
      <div className={styles.content}>
        {type === "success" && <span><Ico e="✅" /></span>}
        {type === "error" && <span><Ico e="❌" /></span>}
        {type === "info" && <span><Ico e="ℹ️" /></span>}
        <p>{message}</p>
      </div>
      <button onClick={() => onRemove(id)} className={styles.close}>×</button>
    </div>
  );
};

const ToastContainer = () => {
  const { toasts, removeToast } = useToast();

  return (
    <div className={styles.container}>
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          id={toast.id}
          message={toast.message}
          type={toast.type}
          onRemove={removeToast}
        />
      ))}
    </div>
  );
};

export default ToastContainer;
