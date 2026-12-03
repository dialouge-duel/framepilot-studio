# Build only after reviewing upstream model/code/dependency licenses.
FROM pytorch/pytorch:2.4.0-cuda12.4-cudnn9-devel

ARG WAN_GIT_REF=main
ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    FRAMEPILOT_WAN_REPO=/opt/Wan2.2 \
    PYTHON=python

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /opt
RUN git clone https://github.com/Wan-Video/Wan2.2.git ${FRAMEPILOT_WAN_REPO} \
    && git -C ${FRAMEPILOT_WAN_REPO} checkout ${WAN_GIT_REF}

WORKDIR /opt/Wan2.2
RUN python -m pip install --no-cache-dir -r requirements.txt \
    && python -m pip install --no-cache-dir runpod boto3

WORKDIR /opt/framepilot
COPY handler.py /opt/framepilot/handler.py
ENV PYTHONPATH=/opt/framepilot
CMD ["python", "-u", "-c", "import runpod; from handler import handler; runpod.serverless.start({'handler': handler})"]
