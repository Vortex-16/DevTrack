export const aiMlRoadmap = {
    id: 'ai_ml',
    title: 'AI, ML & Data Science',
    description: 'From Python & math foundations to training models, RAG systems, and MLOps',
    icon: '🤖',
    color: '#10b981',
    gradient: 'from-emerald-500 to-teal-600',
    totalTopics: 0,
    sections: [
        {
            id: 'python-math',
            title: 'Python & Math Foundations',
            color: '#10b981',
            topics: [
                { id: 'python-ds', label: 'Python, NumPy & Pandas', type: 'required' },
                { id: 'linear-algebra', label: 'Linear Algebra (Vectors & Matrices)', type: 'required' },
                { id: 'probability-stats', label: 'Probability, Distributions & Hypothesis Testing', type: 'required' },
                { id: 'data-viz', label: 'Matplotlib & Exploratory Data Analysis', type: 'recommended' },
            ],
        },
        {
            id: 'classical-ml',
            title: 'Classical Machine Learning',
            color: '#3b82f6',
            topics: [
                { id: 'supervised', label: 'Regression, Trees & Gradient Boosting', type: 'required' },
                { id: 'validation', label: 'Train/Val/Test Splits, Cross-Validation & Leakage', type: 'required' },
                { id: 'metrics', label: 'Precision, Recall, F1, ROC-AUC & RMSE', type: 'required' },
                {
                    id: 'unsupervised',
                    label: 'Clustering (K-Means) & Dimensionality Reduction (PCA)',
                    type: 'recommended',
                },
            ],
        },
        {
            id: 'deep-learning-llm',
            title: 'Deep Learning & Applied LLMs',
            color: '#8b5cf6',
            topics: [
                { id: 'pytorch', label: 'PyTorch Tensors, Autograd & Training Loops', type: 'required' },
                { id: 'transformers', label: 'Attention & Transformer Architectures', type: 'recommended' },
                { id: 'rag-eval', label: 'Embeddings, RAG Pipelines & LLM Evaluation', type: 'required' },
                {
                    id: 'kaggle-comp',
                    label: 'Reproducible Kaggle Workflows & Feature Engineering',
                    type: 'recommended',
                },
            ],
        },
        {
            id: 'mlops-serve',
            title: 'Serving & Production MLOps',
            color: '#f59e0b',
            topics: [
                { id: 'fastapi-infer', label: 'Model Inference APIs (FastAPI / Docker)', type: 'required' },
                { id: 'drift-monitoring', label: 'Dataset Versioning & Drift Monitoring', type: 'optional' },
            ],
        },
    ],
};
