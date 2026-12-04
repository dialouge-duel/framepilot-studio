# Experimental CogVideoX-2B worker. Model weights are mounted separately.
FROM pytorch/pytorch:2.6.0-cuda12.4-cudnn9-runtime

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    FRAMEPILOT_COGVIDEOX_MODEL_PATH=/models/CogVideoX-2b

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*

RUN python -m pip install --no-cache-dir \
    "diffusers==0.35.1" "transformers==4.57.1" "accelerate==1.11.0" \
    "huggingface_hub==0.36.0" "safetensors>=0.4.5" \
    "tokenizers==0.22.1" "imageio-ffmpeg>=0.5.1" runpod boto3

WORKDIR /opt/framepilot
COPY handler.py test_handler.py ./
RUN python -m py_compile handler.py test_handler.py \
    && python -m unittest -v test_handler.py

CMD ["python", "-u", "-c", "import runpod; from handler import handler; runpod.serverless.start({'handler': handler})"]
